const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const db = require("../models");
const { TOKEN_ISSUER, getJwtSecret } = require("./authToken");
const { sendRegistrationOtpEmail } = require("./emailService");

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const REGISTRATION_TOKEN_TTL_SECONDS = 15 * 60;
const REGISTRATION_TOKEN_AUDIENCE = "bookingcare-registration";
const pendingOtps = new Map();
const resendCooldowns = new Map();

const messages = {
  invalidEmail: {
    vi: "Vui lòng nhập email hợp lệ (không dùng địa chỉ nội bộ).",
    en: "Enter a valid email address (internal addresses are not allowed).",
  },
  emailExists: {
    vi: "Email đã tồn tại trong hệ thống.",
    en: "This email is already registered.",
  },
  otpCooldown: {
    vi: "Vui lòng đợi trước khi gửi mã OTP mới.",
    en: "Please wait before requesting another OTP.",
  },
  otpExpired: {
    vi: "Mã OTP không đúng hoặc đã hết hạn. Vui lòng gửi mã mới.",
    en: "The OTP is invalid or expired. Please request a new code.",
  },
  otpInvalid: {
    vi: "Mã OTP không đúng.",
    en: "The OTP is incorrect.",
  },
  tooManyAttempts: {
    vi: "Bạn đã nhập sai OTP quá số lần cho phép. Vui lòng gửi mã mới.",
    en: "Too many incorrect OTP attempts. Please request a new code.",
  },
};

const message = (key, lang) => messages[key][lang === "en" ? "en" : "vi"];
const normalizeEmail = (email) => String(email || "").trim().toLowerCase();
const hashOtp = (email, otp) =>
  crypto.createHash("sha256").update(`${email}:${otp}`).digest();

const cleanupExpiredOtps = () => {
  const now = Date.now();
  for (const [email, record] of pendingOtps) {
    if (record.expiresAt <= now) pendingOtps.delete(email);
  }
  for (const [email, resendAt] of resendCooldowns) {
    if (resendAt <= now) resendCooldowns.delete(email);
  }
};

const cleanupTimer = setInterval(cleanupExpiredOtps, 60 * 1000);
cleanupTimer.unref?.();

const validateRegistrationEmail = (email, lang = "vi") => {
  const normalizedEmail = normalizeEmail(email);
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const domain = normalizedEmail.split("@")[1] || "";
  if (
    !emailPattern.test(normalizedEmail) ||
    domain.endsWith(".local") ||
    domain === "localhost"
  ) {
    return {
      errCode: 1,
      message: message("invalidEmail", lang),
    };
  }
  return { errCode: 0, email: normalizedEmail };
};

const requestRegistrationOtp = async (email, lang = "vi") => {
  cleanupExpiredOtps();
  const validation = validateRegistrationEmail(email, lang);
  if (validation.errCode !== 0) return validation;

  getJwtSecret();
  const normalizedEmail = validation.email;
  const existingUser = await db.User.findOne({
    where: { email: normalizedEmail },
    attributes: ["id"],
    raw: true,
  });
  if (existingUser) {
    return {
      errCode: 2,
      message: message("emailExists", lang),
    };
  }

  const now = Date.now();
  const currentRecord = pendingOtps.get(normalizedEmail);
  const resendAt =
    resendCooldowns.get(normalizedEmail) || currentRecord?.resendAt || 0;
  if (resendAt > now) {
    return {
      errCode: 429,
      message: message("otpCooldown", lang),
      retryAfterSeconds: Math.ceil((resendAt - now) / 1000),
    };
  }

  const otp = crypto.randomInt(100000, 1000000).toString();
  const record = {
    otpHash: hashOtp(normalizedEmail, otp),
    expiresAt: now + OTP_TTL_MS,
    resendAt: now + RESEND_COOLDOWN_MS,
    attempts: 0,
  };
  pendingOtps.set(normalizedEmail, record);
  resendCooldowns.set(normalizedEmail, record.resendAt);

  try {
    await sendRegistrationOtpEmail({ toEmail: normalizedEmail, otp });
  } catch (error) {
    if (pendingOtps.get(normalizedEmail) === record) {
      pendingOtps.delete(normalizedEmail);
    }
    if (resendCooldowns.get(normalizedEmail) === record.resendAt) {
      resendCooldowns.delete(normalizedEmail);
    }
    throw error;
  }

  return {
    errCode: 0,
    message:
      lang === "en"
        ? "A verification code has been sent to your email."
        : "Đã gửi mã OTP đến email của bạn.",
    expiresInSeconds: OTP_TTL_MS / 1000,
    resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
  };
};

const verifyAndConsumeRegistrationOtp = (email, otp, lang = "vi") => {
  cleanupExpiredOtps();
  const normalizedEmail = normalizeEmail(email);
  const record = pendingOtps.get(normalizedEmail);
  if (!record) {
    return { errCode: 4, message: message("otpExpired", lang) };
  }

  const submittedOtp = String(otp || "");
  const submittedHash = hashOtp(normalizedEmail, submittedOtp);
  const isMatch =
    /^\d{6}$/.test(submittedOtp) &&
    crypto.timingSafeEqual(record.otpHash, submittedHash);
  if (!isMatch) {
    record.attempts += 1;
    if (record.attempts >= MAX_ATTEMPTS) {
      pendingOtps.delete(normalizedEmail);
      return { errCode: 5, message: message("tooManyAttempts", lang) };
    }
    return { errCode: 3, message: message("otpInvalid", lang) };
  }

  pendingOtps.delete(normalizedEmail);
  return { errCode: 0 };
};

const verifyRegistrationOtp = async (email, otp, lang = "vi") => {
  const validation = validateRegistrationEmail(email, lang);
  if (validation.errCode !== 0) return validation;

  const normalizedEmail = validation.email;
  const existingUser = await db.User.findOne({
    where: { email: normalizedEmail },
    attributes: ["id"],
    raw: true,
  });
  if (existingUser) {
    return {
      errCode: 2,
      message: message("emailExists", lang),
    };
  }

  const secret = getJwtSecret();
  const otpResult = verifyAndConsumeRegistrationOtp(
    normalizedEmail,
    otp,
    lang,
  );
  if (otpResult.errCode !== 0) return otpResult;

  return {
    errCode: 0,
    message:
      lang === "en"
        ? "Email verified. Complete your account registration."
        : "Email đã được xác thực. Vui lòng hoàn tất thông tin đăng ký.",
    registrationToken: jwt.sign(
      { email: normalizedEmail, purpose: "register" },
      secret,
      {
        subject: normalizedEmail,
        issuer: TOKEN_ISSUER,
        audience: REGISTRATION_TOKEN_AUDIENCE,
        expiresIn: REGISTRATION_TOKEN_TTL_SECONDS,
      },
    ),
    expiresInSeconds: REGISTRATION_TOKEN_TTL_SECONDS,
  };
};

const isValidRegistrationToken = (token, email) => {
  if (typeof token !== "string" || !token.trim()) return false;

  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret(), {
      issuer: TOKEN_ISSUER,
      audience: REGISTRATION_TOKEN_AUDIENCE,
      subject: email,
    });
  } catch (error) {
    if (
      error.name === "TokenExpiredError" ||
      error.name === "JsonWebTokenError" ||
      error.name === "NotBeforeError"
    ) {
      return false;
    }
    throw error;
  }

  return (
    typeof payload === "object" &&
    payload.email === email &&
    payload.purpose === "register"
  );
};

module.exports = {
  requestRegistrationOtp,
  verifyRegistrationOtp,
  validateRegistrationEmail,
  verifyAndConsumeRegistrationOtp,
  isValidRegistrationToken,
};

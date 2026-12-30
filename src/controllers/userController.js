const userService = require("../services/userService");
const { createAccessToken } = require("../services/authToken");

const handleSendRegistrationOtp = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const result = await userService.requestRegistrationOtp(
      req.body?.email,
      lang,
    );
    const statusCode =
      result.errCode === 0
        ? 200
        : result.errCode === 429
          ? 429
          : result.errCode === 2
            ? 409
            : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    const lang = req.lang || "vi";
    if (error.code === "MAIL_NOT_CONFIGURED") {
      console.error("Registration OTP mail configuration error:", error.code);
      return res.status(500).json({
        errCode: -1,
        message:
          lang === "en"
            ? "Registration email delivery is not configured on the server."
            : "Máy chủ chưa cấu hình dịch vụ gửi email đăng ký (MAIL_USER/MAIL_PASS).",
      });
    }
    if (error.code === "JWT_SECRET_NOT_CONFIGURED") {
      console.error("Registration token configuration error:", error.code);
      return res.status(500).json({
        errCode: -1,
        message:
          lang === "en"
            ? "Registration token signing is not configured on the server."
            : "Máy chủ chưa cấu hình khóa ký token xác thực đăng ký (JWT_SECRET).",
      });
    }
    if (error.code === "MAIL_DELIVERY_FAILED") {
      console.error("Registration OTP mail delivery error:", {
        code: error.cause?.code || "UNKNOWN",
        message: error.cause?.message || error.message,
      });
      return res.status(502).json({
        errCode: -1,
        message:
          lang === "en"
            ? `Gmail could not deliver the verification email (${error.cause?.code || "delivery error"}). Please try again.`
            : `Gmail không gửi được email xác thực (${error.cause?.code || "lỗi gửi mail"}). Vui lòng thử lại.`,
      });
    }
    console.error("Registration OTP request error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        lang === "en"
          ? "Unable to process the OTP request because of a server error."
          : "Không thể xử lý yêu cầu OTP do lỗi hệ thống. Vui lòng thử lại.",
    });
  }
};

const handleVerifyRegistrationOtp = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const result = await userService.verifyRegistrationOtp(
      req.body?.email,
      req.body?.otp,
      lang,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 409 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Verify registration OTP error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        error.code === "JWT_SECRET_NOT_CONFIGURED"
          ? (req.lang || "vi") === "en"
            ? "Registration token signing is not configured on the server."
            : "Máy chủ chưa cấu hình khóa ký token xác thực đăng ký (JWT_SECRET)."
          : (req.lang || "vi") === "en"
            ? "Unable to verify the email because of a server error."
            : "Không thể xác thực email do lỗi hệ thống. Vui lòng thử lại.",
    });
  }
};

const handleRegister = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const result = await userService.handleRegister(req.body, lang);
    const statusCode = result.errCode === 0 ? 201 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Register controller error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleLogin = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const { email, password } = req.body || {};
    const result = await userService.handleLogin(email, password, lang);
    if (result.errCode === 0) {
      result.token = createAccessToken(result.user);
    }
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Login controller error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const lang = req.lang || "vi";
    const userId = req.query?.id || "ALL";
    const result = await userService.getAllUsers(userId, lang);
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get all users controller error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleGetDoctorDetailById = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.getDoctorDetailById(req.query.id, lang);
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get doctor detail error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleGetCurrentProfile = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.getCurrentUserProfile(
      req.authUser.id,
      lang,
    );
    return res.status(result.errCode === 0 ? 200 : 404).json(result);
  } catch (error) {
    console.error("Get current profile error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Unable to load profile"
          : "Không thể tải thông tin tài khoản",
    });
  }
};

const handleUpdateCurrentProfile = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.updateCurrentUserProfile(
      req.authUser.id,
      req.body,
      lang,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Update current profile error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Unable to update profile"
          : "Không thể cập nhật thông tin tài khoản",
    });
  }
};

const handleChangeCurrentPassword = async (req, res) => {
  try {
    const lang = req.lang || req.query.lang || "vi";
    const result = await userService.changeCurrentUserPassword(
      req.authUser.id,
      req.body,
      lang,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Change current password error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        (req.lang || req.query.lang || "vi") === "en"
          ? "Unable to change password"
          : "Không thể đổi mật khẩu",
    });
  }
};

module.exports = {
  handleSendRegistrationOtp,
  handleVerifyRegistrationOtp,
  handleRegister,
  handleLogin,
  getAllUsers,
  handleGetDoctorDetailById,
  handleGetCurrentProfile,
  handleUpdateCurrentProfile,
  handleChangeCurrentPassword,
};

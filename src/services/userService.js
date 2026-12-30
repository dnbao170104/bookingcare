const bcrypt = require("bcryptjs");
const db = require("../models");
const registrationOtpService = require("./registrationOtpService");

const SALT_ROUNDS = 10;

const MESSAGES = {
  missingFields: {
    vi: "Vui lòng nhập đầy đủ thông tin bắt buộc",
    en: "Missing required parameters",
  },
  invalidEmail: {
    vi: "Định dạng email không hợp lệ",
    en: "Invalid email format",
  },
  emailExists: {
    vi: "Email đã tồn tại trong hệ thống",
    en: "Email already exists",
  },
  invalidRole: {
    vi: "Vai trò (roleId) không hợp lệ hoặc không tồn tại",
    en: "Invalid or non-existent roleId",
  },
  forbiddenAdminRegister: {
    vi: "Không thể đăng ký tài khoản Admin qua cổng đăng ký",
    en: "Admin accounts cannot be registered publicly",
  },
  accountDisabled: {
    vi: "Tài khoản đã bị vô hiệu hóa, vui lòng liên hệ quản trị viên",
    en: "Account has been disabled, please contact administrator",
  },
  userNotFound: {
    vi: "Không tìm thấy người dùng",
    en: "User not found",
  },
  wrongPassword: {
    vi: "Mật khẩu không chính xác",
    en: "Incorrect password",
  },
  registerSuccess: {
    vi: "Đăng ký tài khoản thành công",
    en: "Registered successfully",
  },
  loginSuccess: {
    vi: "Đăng nhập thành công",
    en: "Logged in successfully",
  },
  getUsersSuccess: {
    vi: "Lấy danh sách người dùng thành công",
    en: "Fetched users successfully",
  },
};

const getMsg = (key, lang = "vi") => {
  const safeLang = lang === "en" ? "en" : "vi";
  return MESSAGES[key]?.[safeLang] || MESSAGES[key]?.vi || "";
};

const hashPassword = async (password) => {
  const salt = bcrypt.genSaltSync(SALT_ROUNDS);
  return bcrypt.hashSync(password, salt);
};

const normalizeImageValue = (image) => {
  if (!image) return "";
  let buffer = image;
  if (
    !Buffer.isBuffer(buffer) &&
    buffer?.type === "Buffer" &&
    Array.isArray(buffer.data)
  ) {
    buffer = Buffer.from(buffer.data);
  }
  if (Buffer.isBuffer(buffer)) {
    const header = buffer.subarray(0, 16).toString("ascii").trimStart();
    const mimeType = buffer
      .subarray(0, 4)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
      ? "image/png"
      : buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
        ? "image/jpeg"
        : header.startsWith("GIF")
          ? "image/gif"
          : header.startsWith("<svg") || header.startsWith("<?xml")
            ? "image/svg+xml"
            : buffer.subarray(8, 12).toString("ascii") === "WEBP"
              ? "image/webp"
              : "image/jpeg";
    return `data:${mimeType};base64,${buffer.toString("base64")}`;
  }
  return String(image);
};

const getLegacyAllcode = async (model, whereField, whereValue, codeField, type) => {
  const tableValue = model.getTableName();
  const tableName =
    typeof tableValue === "string" ? tableValue : tableValue.tableName;
  const columns = await db.sequelize
    .getQueryInterface()
    .describeTable(tableName);
  if (!columns[whereField] || !columns[codeField]) return null;

  const escapedTable = tableName.replace(/`/g, "``");
  const rows = await db.sequelize.query(
    `SELECT \`${codeField}\` AS codeKey FROM \`${escapedTable}\` WHERE \`${whereField}\` = :whereValue LIMIT 1`,
    {
      replacements: { whereValue },
      type: db.Sequelize.QueryTypes.SELECT,
    },
  );
  const codeKey = rows[0]?.codeKey;
  if (!codeKey) return null;

  const allcode = await db.Allcode.findOne({
    where: { key: codeKey, type },
    attributes: ["key", "valueVi", "valueEn"],
    raw: true,
  });
  return allcode
    ? {
        ...allcode,
        value: allcode.valueVi || allcode.valueEn || allcode.key,
      }
    : null;
};

const getUserTableColumns = async () => {
  const tableName = db.User.getTableName();
  return db.sequelize
    .getQueryInterface()
    .describeTable(typeof tableName === "string" ? tableName : tableName.tableName);
};

const hasPhysicalUserColumn = (columns, attribute) => {
  const definition = db.User.rawAttributes[attribute];
  return Boolean(definition && columns[definition.field || attribute]);
};

const normalizeGender = (gender) => {
  if (typeof gender === "boolean") return gender;
  if (gender === 1 || ["1", "m", "male", "true"].includes(String(gender).toLowerCase())) {
    return true;
  }
  if (gender === 0 || ["0", "f", "female", "false"].includes(String(gender).toLowerCase())) {
    return false;
  }
  return null;
};

const getCurrentUserProfile = async (userId, lang = "vi") => {
  const columns = await getUserTableColumns();
  const attributes = [
    "id",
    "email",
    "firstName",
    "lastName",
    "gender",
    "address",
    "roleId",
    "isActive",
    "phoneNumber",
    "image",
  ].filter((attribute) => hasPhysicalUserColumn(columns, attribute));

  const user = await db.User.findByPk(userId, { attributes, raw: true });
  if (!user) {
    return {
      errCode: 2,
      message: lang === "en" ? "User not found" : "Không tìm thấy người dùng",
    };
  }

  return {
    errCode: 0,
    message: lang === "en" ? "Profile loaded" : "Đã tải thông tin tài khoản",
    data: {
      ...user,
    },
    capabilities: {
      phoneNumber: hasPhysicalUserColumn(columns, "phoneNumber"),
      image: hasPhysicalUserColumn(columns, "image"),
    },
  };
};

const updateCurrentUserProfile = async (userId, data = {}, lang = "vi") => {
  const columns = await getUserTableColumns();
  const firstName = String(data.firstName || "").trim();
  const lastName = String(data.lastName || "").trim();
  const gender = normalizeGender(data.gender);

  if (!firstName || !lastName) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "First and last name are required"
          : "Vui lòng nhập họ và tên",
    };
  }
  if (gender === null) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid gender" : "Giới tính không hợp lệ",
    };
  }

  const writableAttributes = Object.keys(db.User.rawAttributes).filter(
    (attribute) => hasPhysicalUserColumn(columns, attribute),
  );
  const user = await db.User.findByPk(userId, {
    attributes: writableAttributes,
  });
  if (!user) {
    return {
      errCode: 2,
      message: lang === "en" ? "User not found" : "Không tìm thấy người dùng",
    };
  }

  const updateFields = {
    firstName,
    lastName,
    gender,
    address: data.address ? String(data.address).trim() : null,
  };
  const unsupportedFields = [];

  if (data.phoneNumber !== undefined) {
    if (hasPhysicalUserColumn(columns, "phoneNumber")) {
      const phoneNumber = String(data.phoneNumber || "").trim();
      if (phoneNumber.length > 32) {
        return {
          errCode: 1,
          message:
            lang === "en"
              ? "Phone number must be 32 characters or fewer"
              : "Số điện thoại không được vượt quá 32 ký tự",
        };
      }
      updateFields.phoneNumber = phoneNumber || null;
    } else {
      unsupportedFields.push("phoneNumber");
    }
  }

  const imageValue = data.image;
  if (imageValue !== undefined) {
    if (hasPhysicalUserColumn(columns, "image")) {
      const image = String(imageValue || "").trim();
      const isImageDataUrl =
        /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(
          image,
        );
      let isHttpUrl = false;
      try {
        const url = new URL(image);
        isHttpUrl = url.protocol === "http:" || url.protocol === "https:";
      } catch {
        isHttpUrl = false;
      }

      if (
        image.length > 1_900_000 ||
        (image !== "" && !isImageDataUrl && !isHttpUrl)
      ) {
        return {
          errCode: 1,
          message:
            lang === "en"
              ? "Image must be a valid URL or PNG/JPEG/WebP image"
              : "Ảnh đại diện phải là URL hợp lệ hoặc ảnh PNG/JPEG/WebP",
        };
      }
      updateFields.image = image || null;
    } else {
      unsupportedFields.push("image");
    }
  }

  await user.update(updateFields);
  const result = await getCurrentUserProfile(userId, lang);
  return {
    ...result,
    message:
      lang === "en" ? "Profile updated" : "Cập nhật thông tin thành công",
    unsupportedFields,
  };
};

const changeCurrentUserPassword = async (userId, data = {}, lang = "vi") => {
  const { currentPassword, newPassword, confirmPassword } = data;
  if (!currentPassword || !newPassword || !confirmPassword) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Please fill in all password fields"
          : "Vui lòng nhập đầy đủ các trường mật khẩu",
    };
  }
  if (String(newPassword).length < 6) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "New password must be at least 6 characters"
          : "Mật khẩu mới phải có ít nhất 6 ký tự",
    };
  }
  if (newPassword !== confirmPassword) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Password confirmation does not match"
          : "Xác nhận mật khẩu mới không khớp",
    };
  }
  if (newPassword === currentPassword) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "New password must differ from current password"
          : "Mật khẩu mới phải khác mật khẩu hiện tại",
    };
  }

  const user = await db.User.findByPk(userId, {
    attributes: ["id", "password"],
  });
  if (!user) {
    return {
      errCode: 2,
      message: lang === "en" ? "User not found" : "Không tìm thấy người dùng",
    };
  }
  if (!(await bcrypt.compare(currentPassword, user.password))) {
    return {
      errCode: 3,
      message:
        lang === "en"
          ? "Current password is incorrect"
          : "Mật khẩu hiện tại không đúng",
    };
  }

  user.password = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await user.save({ fields: ["password"] });
  return {
    errCode: 0,
    message:
      lang === "en" ? "Password changed successfully" : "Đổi mật khẩu thành công",
  };
};

const checkUserEmail = async (email) => {
  const user = await db.User.findOne({
    where: { email: email.trim().toLowerCase() },
    attributes: ["id", "email"],
    raw: true,
  });
  return !!user;
};

const requestRegistrationOtp = (email, lang = "vi") =>
  registrationOtpService.requestRegistrationOtp(email, lang);

const verifyRegistrationOtp = (email, otp, lang = "vi") =>
  registrationOtpService.verifyRegistrationOtp(email, otp, lang);

const handleRegister = async (data = {}, lang = "vi") => {
  const validation = registrationOtpService.validateRegistrationEmail(
    data.email,
    lang,
  );
  if (validation.errCode !== 0) return validation;

  const normalizedEmail = validation.email;
  const firstName = String(data.firstName || "").trim();
  const lastName = String(data.lastName || "").trim();
  const phoneNumber = String(data.phoneNumber || "").trim();
  const password = String(data.password || "");
  const confirmPassword = String(data.confirmPassword || "");
  const registrationToken = data.registrationToken;
  const address = String(data.address || "").trim();

  if (!firstName || !lastName || !phoneNumber || !password || !confirmPassword) {
    return {
      errCode: 1,
      message: getMsg("missingFields", lang),
    };
  }
  if (firstName.length > 100 || lastName.length > 100) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "First and last names must be 100 characters or fewer."
          : "Họ và tên không được vượt quá 100 ký tự.",
    };
  }
  if (address.length > 255) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Address must be 255 characters or fewer."
          : "Địa chỉ không được vượt quá 255 ký tự.",
    };
  }
  if (password.length < 6) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Password must be at least 6 characters."
          : "Mật khẩu phải có ít nhất 6 ký tự.",
    };
  }
  if (password !== confirmPassword) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Password confirmation does not match."
          : "Mật khẩu xác nhận không khớp.",
    };
  }
  if (!/^(?:\d{9,11}|\+84\d{9,10})$/.test(phoneNumber)) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Enter a valid phone number."
          : "Số điện thoại không hợp lệ.",
    };
  }
  if (!registrationToken) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Verify your email before creating an account."
          : "Vui lòng xác thực email trước khi đăng ký tài khoản.",
    };
  }
  if (
    data.gender !== undefined &&
    data.gender !== "" &&
    normalizeGender(data.gender) === null
  ) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid gender." : "Giới tính không hợp lệ.",
    };
  }

  if (await checkUserEmail(normalizedEmail)) {
    return {
      errCode: 3,
      message: getMsg("emailExists", lang),
    };
  }

  if (
    !registrationOtpService.isValidRegistrationToken(
      registrationToken,
      normalizedEmail,
    )
  ) {
    return {
      errCode: 5,
      message:
        lang === "en"
          ? "Email verification has expired or does not match. Please verify your email again."
          : "Token xác thực email không hợp lệ, đã hết hạn hoặc không khớp. Vui lòng xác thực lại email.",
    };
  }

  const validRole = await db.Allcode.findOne({
    where: { key: "R3", type: "ROLE" },
    attributes: ["key"],
    raw: true,
  });
  if (!validRole) {
    return {
      errCode: 4,
      message: getMsg("invalidRole", lang),
    };
  }

  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
  const createPayload = {
    email: normalizedEmail,
    password: hashedPassword,
    firstName,
    lastName,
    phoneNumber,
    address: address || null,
    gender:
      data.gender !== undefined && data.gender !== ""
        ? normalizeGender(data.gender)
        : true,
    roleId: "R3",
  };
  if (db.User.rawAttributes?.isActive) createPayload.isActive = true;

  const createdUser = await db.User.create(createPayload);
  const userObj = createdUser.get({ plain: true });
  delete userObj.password;

  return {
    errCode: 0,
    message: getMsg("registerSuccess", lang),
    user: userObj,
  };
};

const handleLogin = async (email, password, lang = "vi") => {
  if (!email || !password) {
    return {
      errCode: 1,
      message: getMsg("missingFields", lang),
    };
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await db.User.findOne({
    where: { email: normalizedEmail },
    raw: true,
  });

  if (!user) {
    return {
      errCode: 2,
      message: getMsg("userNotFound", lang),
    };
  }

  // Chặn tài khoản đã bị vô hiệu hóa
  if (user.isActive === false || user.isActive === 0) {
    return {
      errCode: 403,
      message: getMsg("accountDisabled", lang),
    };
  }

  const isPasswordValid = bcrypt.compareSync(password, user.password);
  if (!isPasswordValid) {
    return {
      errCode: 3,
      message: getMsg("wrongPassword", lang),
    };
  }

  delete user.password;

  return {
    errCode: 0,
    message: getMsg("loginSuccess", lang),
    user,
  };
};

const getAllUsers = async (userId = "ALL", lang = "vi") => {
  const attributes = [
    "id",
    "email",
    "firstName",
    "lastName",
    "address",
    "gender",
    "roleId",
    ...(db.User.rawAttributes?.isActive ? ["isActive"] : []),
    "image",
    "createdAt",
    "updatedAt",
  ];

  if (userId === "ALL") {
    const users = await db.User.findAll({
      attributes,
      order: [["id", "DESC"]],
      raw: true,
    });
    return {
      errCode: 0,
      message: getMsg("getUsersSuccess", lang),
      users,
    };
  }

  const user = await db.User.findOne({
    where: { id: userId },
    attributes,
    raw: true,
  });

  if (!user) {
    return {
      errCode: 2,
      message: getMsg("userNotFound", lang),
      users: null,
    };
  }

  return {
    errCode: 0,
    message: getMsg("getUsersSuccess", lang),
    users: user,
  };
};

const getDoctorDetailById = async (id, lang = "vi") => {
  const doctorId = Number(id);
  if (!Number.isInteger(doctorId) || doctorId <= 0) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid doctor ID" : "Mã bác sĩ không hợp lệ",
    };
  }

  const doctor = await db.User.findOne({
    where: { id: doctorId, roleId: "R2" },
    attributes: [
      "id",
      "email",
      "firstName",
      "lastName",
      "image",
      "roleId",
      "isActive",
    ],
    include: db.Doctor_Infor
      ? [
          {
            model: db.Doctor_Infor,
            as: "Doctor_Infor",
            required: false,
            include: [
              ...(db.Clinic
                ? [
                    {
                      model: db.Clinic,
                      as: "clinicData",
                      required: false,
                    },
                  ]
                : []),
              ...(db.Specialty
                ? [
                    {
                      model: db.Specialty,
                      as: "specialtyData",
                      required: false,
                    },
                  ]
                : []),
            ],
          },
        ]
      : [],
  });

  if (!doctor) {
    return {
      errCode: 2,
      message: lang === "en" ? "Doctor not found" : "Không tìm thấy bác sĩ",
    };
  }

  const data = doctor.get({ plain: true });
  data.image = normalizeImageValue(data.image);
  data.positionData = await getLegacyAllcode(
    db.User,
    "id",
    doctorId,
    "positionId",
    "POSITION",
  );
  const info = data.Doctor_Infor;
  if (info) {
    info.clinicData = info.clinicData
      ? { ...info.clinicData, image: normalizeImageValue(info.clinicData.image) }
      : null;
    info.priceTypeData = await getLegacyAllcode(
      db.Doctor_Infor,
      "doctorId",
      doctorId,
      "priceId",
      "PRICE",
    );
    const fee = Number(info.consultationFee) || 0;
    info.priceData = {
      consultationFee: fee,
      valueVi: fee ? `${fee.toLocaleString("vi-VN")} đ` : "",
      valueEn: fee ? `${fee.toLocaleString("en-US")} VND` : "",
    };
  }

  return {
    errCode: 0,
    message: lang === "en" ? "Doctor details loaded" : "Đã tải thông tin bác sĩ",
    data,
  };
};

module.exports = {
  hashPassword,
  checkUserEmail,
  requestRegistrationOtp,
  verifyRegistrationOtp,
  handleRegister,
  handleLogin,
  getAllUsers,
  getDoctorDetailById,
  getCurrentUserProfile,
  updateCurrentUserProfile,
  changeCurrentUserPassword,
};

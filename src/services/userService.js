const bcrypt = require("bcryptjs");
const db = require("../models");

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

const checkUserEmail = async (email) => {
  const user = await db.User.findOne({
    where: { email: email.trim().toLowerCase() },
    attributes: ["id", "email"],
    raw: true,
  });
  return !!user;
};

const handleRegister = async (data = {}, lang = "vi") => {
  const { email, password, firstName, lastName, address, gender, roleId } =
    data;

  if (!email || !password || !firstName || !lastName) {
    return {
      errCode: 1,
      message: getMsg("missingFields", lang),
    };
  }

  // Tuyệt đối không cho đăng ký tài khoản Admin (R1) từ cổng đăng ký
  if (roleId && String(roleId).trim().toUpperCase() === "R1") {
    return {
      errCode: 403,
      message: getMsg("forbiddenAdminRegister", lang),
    };
  }

  const normalizedEmail = email.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return {
      errCode: 2,
      message: getMsg("invalidEmail", lang),
    };
  }

  const exists = await checkUserEmail(normalizedEmail);
  if (exists) {
    return {
      errCode: 3,
      message: getMsg("emailExists", lang),
    };
  }

  // Cổng đăng ký tự do chỉ cấp quyền bệnh nhân (R3)
  const targetRoleId = "R3";
  const validRole = await db.Allcode.findOne({
    where: {
      key: targetRoleId,
      type: "ROLE",
    },
    attributes: ["key"],
    raw: true,
  });

  if (!validRole) {
    return {
      errCode: 4,
      message: getMsg("invalidRole", lang),
    };
  }

  const hashedPassword = await hashPassword(password);

  let normalizedGender = true;
  if (typeof gender === "boolean") {
    normalizedGender = gender;
  } else if (
    gender === 0 ||
    gender === "0" ||
    gender === "false" ||
    gender === "F"
  ) {
    normalizedGender = false;
  }

  const createPayload = {
    email: normalizedEmail,
    password: hashedPassword,
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    address: address ? address.trim() : null,
    gender: normalizedGender,
    roleId: targetRoleId,
  };

  if (db.User.rawAttributes?.isActive) {
    createPayload.isActive = true;
  }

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
    attributes: { exclude: ["password"] },
    include: db.Doctor_Infor
      ? [
          {
            model: db.Doctor_Infor,
            as: "Doctor_Infor",
            required: false,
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

  return {
    errCode: 0,
    message: lang === "en" ? "Doctor details loaded" : "Đã tải thông tin bác sĩ",
    data: doctor.get({ plain: true }),
  };
};

module.exports = {
  hashPassword,
  checkUserEmail,
  handleRegister,
  handleLogin,
  getAllUsers,
  getDoctorDetailById,
};

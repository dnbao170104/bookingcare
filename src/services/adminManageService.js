const crypto = require("crypto");
const db = require("../models");
const { hashPassword } = require("./userService");

const normalizeGender = (gender) => {
  if (gender === true || gender === 1 || gender === "1" || gender === "M") {
    return true;
  }
  if (
    gender === false ||
    gender === 0 ||
    gender === "0" ||
    gender === "false" ||
    gender === "F"
  ) {
    return false;
  }
  return null;
};

const getAllUsers = async () => {
  const users = await db.User.findAll({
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
    order: [["id", "DESC"]],
  });

  return {
    errCode: 0,
    message: "OK",
    data: users.map((u) => u.get({ plain: true })),
  };
};

const upsertUserAndDoctorInfor = async (data = {}, lang = "vi") => {
  const {
    id,
    email,
    password,
    firstName,
    lastName,
    gender,
    phoneNumber,
    address,
    roleId = "R3",
    specialtyId,
    nameClinic,
    addressClinic,
    consultationFee,
    depositRate,
  } = data;

  if (!email && !id) {
    return {
      errCode: 1,
      message: lang === "en" ? "Email is required" : "Vui lòng nhập email",
    };
  }
  let userRecord = null;
  if (id) {
    userRecord = await db.User.findOne({ where: { id: Number(id) } });
  }

  const normalizedGender = normalizeGender(gender);
  if (userRecord) {
    if (gender !== undefined && gender !== "" && normalizedGender === null) {
      return {
        errCode: 1,
        message:
          lang === "en" ? "Invalid gender" : "Giới tính không hợp lệ",
      };
    }
    const updateFields = {
      firstName: firstName ?? userRecord.firstName,
      lastName: lastName ?? userRecord.lastName,
      ...(gender !== undefined && gender !== ""
        ? { gender: normalizedGender }
        : {}),
      phoneNumber: phoneNumber ?? userRecord.phoneNumber,
      address: address ?? userRecord.address,
      roleId: roleId ?? userRecord.roleId,
    };
    if (email) updateFields.email = String(email).trim();
    if (password && String(password).trim()) {
      updateFields.password = await hashPassword(String(password).trim());
    }
    await userRecord.update(updateFields);
  } else {
    if (normalizedGender === null) {
      return {
        errCode: 1,
        message:
          lang === "en" ? "Gender is required" : "Vui lòng chọn giới tính",
      };
    }

    const existed = await db.User.findOne({
      where: { email: String(email).trim() },
    });
    if (existed) {
      return {
        errCode: 2,
        message:
          lang === "en"
            ? "Email already exists"
            : "Email đã tồn tại trong hệ thống",
      };
    }

    userRecord = await db.User.create({
      email: String(email).trim(),
      password:
        password && String(password).trim()
          ? await hashPassword(String(password).trim())
          : await hashPassword(crypto.randomBytes(8).toString("hex")),
      firstName: firstName || "",
      lastName: lastName || "",
      gender: normalizedGender,
      phoneNumber: phoneNumber || "",
      address: address || "",
      roleId,
    });
  }

  // Nếu là Bác sĩ (R2) và có bảng Doctor_Infor -> tạo/cập nhật thông tin phòng khám & giá khám
  if (roleId === "R2" && db.Doctor_Infor) {
    const doctorInforPayload = {
      doctorId: userRecord.id,
      ...(specialtyId !== undefined && specialtyId !== ""
        ? { specialtyId: Number(specialtyId) }
        : {}),
      ...(nameClinic !== undefined
        ? { nameClinic: String(nameClinic).trim() }
        : {}),
      ...(addressClinic !== undefined
        ? { addressClinic: String(addressClinic).trim() }
        : {}),
      ...(consultationFee !== undefined && consultationFee !== ""
        ? { consultationFee: Number(consultationFee) || 0 }
        : {}),
      ...(depositRate !== undefined && depositRate !== ""
        ? { depositRate: Number(depositRate) || 30 }
        : {}),
    };

    const existingInfor = await db.Doctor_Infor.findOne({
      where: { doctorId: userRecord.id },
    });

    if (existingInfor) {
      await existingInfor.update(doctorInforPayload);
    } else {
      await db.Doctor_Infor.create(doctorInforPayload);
    }
  }

  const plainUser = userRecord.get({ plain: true });
  delete plainUser.password;

  return {
    errCode: 0,
    message:
      lang === "en"
        ? "Saved user successfully"
        : "Lưu thông tin tài khoản thành công",
    data: plainUser,
  };
};

const deleteUserById = async (id, lang = "vi") => {
  if (!id) {
    return { errCode: 1, message: "Thiếu ID người dùng" };
  }
  const user = await db.User.findOne({ where: { id: Number(id) } });
  if (!user) {
    return {
      errCode: 2,
      message: lang === "en" ? "User not found" : "Không tìm thấy người dùng",
    };
  }
  if (user.roleId === "R1") {
    return {
      errCode: 403,
      message:
        lang === "en"
          ? "Admin accounts cannot be deactivated"
          : "Không thể vô hiệu hóa tài khoản Admin.",
    };
  }
  await user.update({ isActive: false });
  return {
    errCode: 0,
    message:
      lang === "en" ? "User deactivated" : "Đã vô hiệu hóa người dùng",
  };
};

const createSpecialty = async (data = {}, lang = "vi") => {
  const name = String(data.name || "").trim();
  if (!name) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Specialty name is required"
          : "Vui lòng nhập tên chuyên khoa",
    };
  }

  const created = await db.Specialty.create({
    name,
    description: data.description ? String(data.description).trim() : "",
    descriptionHTML: data.descriptionHTML || "",
    image: data.image || "",
  });

  return {
    errCode: 0,
    message: lang === "en" ? "Created specialty" : "Tạo chuyên khoa thành công",
    data: created.get({ plain: true }),
  };
};

const getAllBookingsForAdmin = async (query = {}) => {
  const where = {};
  if (query.date) where.date = String(query.date).trim();
  if (query.statusId && query.statusId !== "ALL") {
    where.statusId = String(query.statusId).trim();
  }
  if (query.doctorId && query.doctorId !== "ALL") {
    where.doctorId = Number(query.doctorId);
  }

  const bookings = await db.Booking.findAll({
    where,
    order: [
      ["date", "DESC"],
      ["id", "DESC"],
    ],
    limit: 200,
  });

  return {
    errCode: 0,
    message: "OK",
    data: bookings.map((b) => b.get({ plain: true })),
  };
};
// Trong adminManageService.js
const createDoctorAccount = async (payload = {}) => {
  const {
    email,
    password,
    firstName,
    lastName,
    gender,
    phoneNumber,
    address,
    specialtyId,
    nameClinic,
    addressClinic,
    consultationFee,
    depositRate,
  } = payload;

  if (!email) {
    return { errCode: 1, message: "Vui lòng nhập email bác sĩ." };
  }
  const normalizedGender = normalizeGender(gender);
  if (normalizedGender === null) {
    return { errCode: 1, message: "Vui lòng chọn giới tính." };
  }

  const existed = await db.User.findOne({
    where: { email: String(email).trim() },
  });
  if (existed) {
    return { errCode: 2, message: "Email này đã tồn tại." };
  }

  const doctorUser = await db.User.create({
    email: String(email).trim(),
    password: await hashPassword(
      password && String(password).trim()
        ? String(password).trim()
        : "123456",
    ),
    firstName: firstName || "",
    lastName: lastName || "",
    gender: normalizedGender,
    phoneNumber: phoneNumber || "",
    address: address || "",
    roleId: "R2",
    isActive: true,
  });

  if (db.Doctor_Infor) {
    await db.Doctor_Infor.create({
      doctorId: doctorUser.id,
      specialtyId: specialtyId ? Number(specialtyId) : null,
      nameClinic: nameClinic || "",
      addressClinic: addressClinic || "",
      consultationFee: Number(consultationFee) || 500000,
      depositRate: Number(depositRate) || 30,
    });
  }

  const plain = doctorUser.get({ plain: true });
  delete plain.password;
  return {
    errCode: 0,
    message: "Đã mở tài khoản bác sĩ thành công.",
    data: plain,
  };
};

// Vô hiệu hóa hoặc mở lại tài khoản (không xóa cứng)
const toggleUserActiveStatus = async ({ userId, isActive }) => {
  if (!userId || typeof isActive !== "boolean") {
    return { errCode: 1, message: "Thiếu userId hoặc trạng thái isActive." };
  }

  const user = await db.User.findOne({ where: { id: Number(userId) } });
  if (!user) {
    return { errCode: 2, message: "Không tìm thấy tài khoản." };
  }

  if (user.roleId === "R1" && isActive === false) {
    return { errCode: 403, message: "Không thể vô hiệu hóa tài khoản Admin." };
  }

  await user.update({ isActive });
  return {
    errCode: 0,
    message: isActive ? "Đã mở lại tài khoản." : "Đã vô hiệu hóa tài khoản.",
  };
};

module.exports = {
  getAllUsers,
  upsertUserAndDoctorInfor,
  deleteUserById,
  createDoctorAccount,
  toggleUserActiveStatus,
  createSpecialty,
  getAllBookingsForAdmin,
};

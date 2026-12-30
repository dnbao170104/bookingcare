const crypto = require("crypto");
const db = require("../models");
const { QueryTypes } = require("sequelize");
const { hashPassword } = require("./userService");
const { isValidImageValue } = require("../utils/imageValue");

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
    roleId: requestedRoleId,
    specialtyId,
    clinicId,
    nameClinic,
    addressClinic,
    consultationFee,
    depositRate,
    image,
  } = data;

  if (!email && !id) {
    return {
      errCode: 1,
      message: lang === "en" ? "Email is required" : "Vui lòng nhập email",
    };
  }
  if (!isValidImageValue(image)) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid image" : "Ảnh không hợp lệ",
    };
  }
  let userRecord = null;
  if (id) {
    userRecord = await db.User.findOne({ where: { id: Number(id) } });
  }
  const roleId = requestedRoleId || userRecord?.roleId || "R3";
  let selectedClinic = null;
  if (roleId === "R2" && clinicId !== undefined && clinicId !== null && clinicId !== "") {
    selectedClinic = await db.Clinic.findByPk(Number(clinicId));
    if (!selectedClinic) {
      return {
        errCode: 4,
        message: lang === "en" ? "Clinic not found" : "Không tìm thấy cơ sở y tế",
      };
    }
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
      ...(image !== undefined ? { image: image || null } : {}),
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
      image: image || null,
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
        : selectedClinic
          ? { nameClinic: selectedClinic.name }
        : {}),
      ...(addressClinic !== undefined
        ? { addressClinic: String(addressClinic).trim() }
        : selectedClinic
          ? { addressClinic: selectedClinic.address }
        : {}),
      ...(clinicId !== undefined
        ? { clinicId: selectedClinic ? selectedClinic.id : null }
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
  if (!isValidImageValue(data.image)) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid image" : "Ảnh chuyên khoa không hợp lệ",
    };
  }
  const created = await db.Specialty.create({
    name,
    description: data.description ? String(data.description).trim() : "",
    descriptionHTML: data.descriptionHTML || "",
    image: data.image || null,
  });

  return {
    errCode: 0,
    message: lang === "en" ? "Created specialty" : "Tạo chuyên khoa thành công",
    data: created.get({ plain: true }),
  };
};

const upsertSpecialty = async (data = {}, lang = "vi") => {
  if (!data.id) return createSpecialty(data, lang);
  const specialty = await db.Specialty.findByPk(Number(data.id));
  if (!specialty) {
    return {
      errCode: 2,
      message: lang === "en" ? "Specialty not found" : "Không tìm thấy chuyên khoa",
    };
  }
  const name = String(data.name || "").trim();
  if (!name) {
    return {
      errCode: 1,
      message: lang === "en" ? "Specialty name is required" : "Vui lòng nhập tên chuyên khoa",
    };
  }
  if (!isValidImageValue(data.image)) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid image" : "Ảnh chuyên khoa không hợp lệ",
    };
  }
  await specialty.update({
    name,
    description: data.description ? String(data.description).trim() : "",
    ...(data.image !== undefined ? { image: data.image || null } : {}),
  });
  return {
    errCode: 0,
    message: lang === "en" ? "Specialty updated" : "Cập nhật chuyên khoa thành công",
    data: specialty.get({ plain: true }),
  };
};

const deleteSpecialty = async (id, lang = "vi") => {
  const specialty = await db.Specialty.findByPk(Number(id));
  if (!specialty) {
    return {
      errCode: 2,
      message: lang === "en" ? "Specialty not found" : "Không tìm thấy chuyên khoa",
    };
  }
  if (await db.Doctor_Infor.count({ where: { specialtyId: specialty.id } })) {
    return {
      errCode: 3,
      message:
        lang === "en"
          ? "This specialty is assigned to doctors and cannot be deleted"
          : "Chuyên khoa đang được phân cho bác sĩ nên không thể xóa",
    };
  }
  await specialty.destroy();
  return {
    errCode: 0,
    message: lang === "en" ? "Specialty deleted" : "Đã xóa chuyên khoa",
  };
};

const upsertClinic = async (data = {}, lang = "vi") => {
  const name = String(data.name || "").trim();
  const address = String(data.address || "").trim();
  if (!name || !address) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Clinic name and address are required"
          : "Vui lòng nhập tên và địa chỉ cơ sở y tế",
    };
  }
  if (!isValidImageValue(data.image)) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid image" : "Ảnh cơ sở y tế không hợp lệ",
    };
  }
  const values = {
    name,
    address,
    description: String(data.description || "").trim(),
    ...(data.image !== undefined
      ? { image: data.image ? String(data.image) : null }
      : {}),
  };
  let clinic;
  if (data.id) {
    clinic = await db.Clinic.findByPk(Number(data.id));
    if (!clinic) {
      return {
        errCode: 2,
        message: lang === "en" ? "Clinic not found" : "Không tìm thấy cơ sở y tế",
      };
    }
    await clinic.update(values);
  } else {
    clinic = await db.Clinic.create(values);
  }
  return {
    errCode: 0,
    message: lang === "en" ? "Clinic saved" : "Đã lưu cơ sở y tế",
    data: clinic.get({ plain: true }),
  };
};

const deleteClinic = async (id, lang = "vi") => {
  const clinic = await db.Clinic.findByPk(Number(id));
  if (!clinic) {
    return {
      errCode: 2,
      message: lang === "en" ? "Clinic not found" : "Không tìm thấy cơ sở y tế",
    };
  }
  if (await db.Doctor_Infor.count({ where: { clinicId: clinic.id } })) {
    return {
      errCode: 3,
      message:
        lang === "en"
          ? "This clinic is assigned to doctors and cannot be deleted"
          : "Cơ sở y tế đang có bác sĩ nên không thể xóa",
    };
  }
  await clinic.destroy();
  return {
    errCode: 0,
    message: lang === "en" ? "Clinic deleted" : "Đã xóa cơ sở y tế",
  };
};

const getDashboardMetrics = async () => {
  const [
    users,
    doctors,
    clinics,
    specialties,
    bookings,
    schedules,
    invoices,
    commissions,
  ] = await Promise.all([
    db.User.count(),
    db.User.count({ where: { roleId: "R2" } }),
    db.Clinic.count(),
    db.Specialty.count(),
    db.Booking.findAll({ attributes: ["statusId"], raw: true }),
    db.Schedule.count(),
    db.Invoice.findAll({
      attributes: ["totalAmount", "paymentStatusKey"],
      raw: true,
    }),
    db.Commission.findAll({
      attributes: ["commissionAmount", "status"],
      raw: true,
    }),
  ]);
  const statusCounts = bookings.reduce((counts, booking) => {
    counts[booking.statusId] = (counts[booking.statusId] || 0) + 1;
    return counts;
  }, {});
  const paidRevenue = invoices
    .filter((invoice) => invoice.paymentStatusKey === "PAID")
    .reduce((sum, invoice) => sum + (Number(invoice.totalAmount) || 0), 0);
  const commissionTotal = commissions.reduce(
    (sum, commission) => sum + (Number(commission.commissionAmount) || 0),
    0,
  );
  const cancelledBookings = statusCounts.S4 || 0;
  return {
    errCode: 0,
    data: {
      users,
      doctors,
      clinics,
      specialties,
      bookings: bookings.length,
      schedules,
      completedBookings: statusCounts.S3 || 0,
      cancelledBookings,
      cancellationRate: bookings.length
        ? Number(((cancelledBookings / bookings.length) * 100).toFixed(1))
        : 0,
      noShowBookings: null,
      paidRevenue,
      commissionTotal,
      pendingCommissions: commissions
        .filter((commission) => commission.status === "PENDING")
        .reduce(
          (sum, commission) =>
            sum + (Number(commission.commissionAmount) || 0),
          0,
        ),
    },
  };
};

const getAdminSchedules = async (query = {}) => {
  const where = {};
  if (query.date) where.date = String(query.date).trim();
  if (query.doctorId) where.doctorId = Number(query.doctorId);
  const rows = await db.Schedule.findAll({
    where,
    include: [
      {
        model: db.User,
        as: "doctorData",
        attributes: ["id", "firstName", "lastName"],
        required: false,
      },
      {
        model: db.Allcode,
        as: "timeTypeData",
        attributes: ["key", "valueVi", "valueEn"],
        required: false,
      },
    ],
    order: [
      ["date", "ASC"],
      ["timeType", "ASC"],
    ],
    limit: 500,
  });
  return {
    errCode: 0,
    data: rows.map((row) => row.get({ plain: true })),
  };
};

const getAdminInvoices = async (query = {}) => {
  const where = {};
  if (query.paymentStatusKey && query.paymentStatusKey !== "ALL") {
    where.paymentStatusKey = String(query.paymentStatusKey);
  }
  const rows = await db.Invoice.findAll({
    where,
    order: [["id", "DESC"]],
    limit: 500,
    raw: true,
  });
  return { errCode: 0, data: rows };
};

const updateInvoicePaymentStatus = async (invoiceId, payload = {}, lang = "vi") => {
  const allowedStatuses = [
    "PENDING",
    "PARTIAL",
    "PAID",
    "REFUND_PENDING",
    "REFUNDED",
  ];
  const paymentStatusKey = String(payload.paymentStatusKey || "").trim();
  if (!allowedStatuses.includes(paymentStatusKey)) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid payment status" : "Trạng thái thanh toán không hợp lệ",
    };
  }
  const invoice = await db.Invoice.findByPk(Number(invoiceId));
  if (!invoice) {
    return {
      errCode: 2,
      message: lang === "en" ? "Invoice not found" : "Không tìm thấy hóa đơn",
    };
  }
  const transactionId =
    payload.transactionId === undefined
      ? invoice.transactionId
      : String(payload.transactionId || "").trim() || null;
  if (transactionId && transactionId.length > 255) {
    return {
      errCode: 1,
      message: lang === "en" ? "Transaction reference is too long" : "Mã giao dịch quá dài",
    };
  }
  await invoice.update({ paymentStatusKey, transactionId });
  return {
    errCode: 0,
    message: lang === "en" ? "Invoice payment status updated" : "Đã cập nhật trạng thái thanh toán",
    data: invoice.get({ plain: true }),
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

const getAdminBookingSummary = async (query = {}) => {
  const date = String(query.date || "").trim();
  let summaryDate = date;
  if (!summaryDate) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const dateParts = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    summaryDate = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
  }
  const [year, month, day] = summaryDate.split("-").map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(summaryDate) ||
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    return { errCode: 1, message: "Ngày phải có định dạng YYYY-MM-DD hợp lệ." };
  }

  const search = String(query.search || "").trim().toLocaleLowerCase("vi-VN");
  if (search.length > 100) {
    return { errCode: 1, message: "Từ khóa tìm kiếm không được vượt quá 100 ký tự." };
  }

  const normalizeDoctorImage = (image) => {
    if (!image) return "";
    let value = image;
    if (value && typeof value === "object" && !Buffer.isBuffer(value)) {
      if (Array.isArray(value.data)) value = Buffer.from(value.data);
      else return "";
    }
    if (Buffer.isBuffer(value)) {
      if (!value.length) return "";
      const signature = value.subarray(0, 12).toString("hex");
      const mimeType = signature.startsWith("89504e470d0a1a0a")
        ? "image/png"
        : signature.startsWith("47494638")
          ? "image/gif"
          : signature.startsWith("52494646") && signature.includes("57454250")
            ? "image/webp"
            : "image/jpeg";
      return `data:${mimeType};base64,${value.toString("base64")}`;
    }

    const text = String(value).trim();
    if (!text) return "";
    if (/^(data:image\/|https?:\/\/|\/)/i.test(text)) return text;
    if (/^[A-Za-z0-9+/=\s]+$/.test(text)) {
      return `data:image/jpeg;base64,${text.replace(/\s/g, "")}`;
    }
    return text;
  };

  const searchPattern = `%${search}%`;
  const doctors = await db.sequelize.query(
    `SELECT
       summary.doctorId AS doctorId,
       u.firstName AS firstName,
       u.lastName AS lastName,
       u.image AS image,
       summary.totalBookings AS totalBookings,
       summary.totalPatients AS totalPatients,
       summary.pendingCount AS pendingCount,
       summary.confirmedCount AS confirmedCount,
       summary.doneCount AS doneCount,
       summary.cancelledCount AS cancelledCount
     FROM (
       SELECT
         b.doctorId AS doctorId,
         COUNT(*) AS totalBookings,
         COUNT(DISTINCT b.patientId) AS totalPatients,
         SUM(CASE WHEN b.statusId = 'S1' THEN 1 ELSE 0 END) AS pendingCount,
         SUM(CASE WHEN b.statusId = 'S2' THEN 1 ELSE 0 END) AS confirmedCount,
         SUM(CASE WHEN b.statusId = 'S3' THEN 1 ELSE 0 END) AS doneCount,
         SUM(CASE WHEN b.statusId = 'S4' THEN 1 ELSE 0 END) AS cancelledCount
       FROM bookings AS b
       WHERE b.date = :date
       GROUP BY b.doctorId
     ) AS summary
     LEFT JOIN Users AS u ON u.id = summary.doctorId
     WHERE (
         :search = ''
         OR LOWER(CONCAT_WS(' ', COALESCE(u.lastName, ''), COALESCE(u.firstName, ''))) LIKE :searchPattern
       )
     ORDER BY summary.totalBookings DESC, u.lastName ASC, u.firstName ASC`,
    {
      replacements: { date: summaryDate, search, searchPattern },
      type: QueryTypes.SELECT,
    },
  );
  const totalsRows = await db.sequelize.query(
    `SELECT
       COUNT(*) AS totalBookings,
       COUNT(DISTINCT patientId) AS totalPatients,
       SUM(CASE WHEN statusId = 'S1' THEN 1 ELSE 0 END) AS pendingCount,
       SUM(CASE WHEN statusId = 'S2' THEN 1 ELSE 0 END) AS confirmedCount,
       SUM(CASE WHEN statusId = 'S3' THEN 1 ELSE 0 END) AS doneCount,
       SUM(CASE WHEN statusId = 'S4' THEN 1 ELSE 0 END) AS cancelledCount
     FROM bookings
     WHERE date = :date`,
    {
      replacements: { date: summaryDate },
      type: QueryTypes.SELECT,
    },
  );
  const toCount = (value) => Number(value) || 0;
  const rawTotals = totalsRows[0] || {};

  return {
    errCode: 0,
    message: "OK",
    data: {
      date: summaryDate,
      doctors: doctors.map((doctor) => ({
        doctorId: doctor.doctorId,
        firstName: doctor.firstName || "",
        lastName: doctor.lastName || "",
        doctorName:
          [doctor.lastName, doctor.firstName].filter(Boolean).join(" ") ||
          `Bác sĩ #${doctor.doctorId}`,
        image: normalizeDoctorImage(doctor.image),
        totalBookings: toCount(doctor.totalBookings),
        totalPatients: toCount(doctor.totalPatients),
        pendingCount: toCount(doctor.pendingCount),
        confirmedCount: toCount(doctor.confirmedCount),
        doneCount: toCount(doctor.doneCount),
        cancelledCount: toCount(doctor.cancelledCount),
      })),
      totals: {
        totalBookings: toCount(rawTotals.totalBookings),
        totalPatients: toCount(rawTotals.totalPatients),
        pendingCount: toCount(rawTotals.pendingCount),
        confirmedCount: toCount(rawTotals.confirmedCount),
        doneCount: toCount(rawTotals.doneCount),
        cancelledCount: toCount(rawTotals.cancelledCount),
      },
    },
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
    clinicId,
    nameClinic,
    addressClinic,
    consultationFee,
    depositRate,
    image,
  } = payload;

  if (!email) {
    return { errCode: 1, message: "Vui lòng nhập email bác sĩ." };
  }
  if (!isValidImageValue(image)) {
    return { errCode: 1, message: "Ảnh đại diện không hợp lệ." };
  }
  const normalizedGender = normalizeGender(gender);
  if (normalizedGender === null) {
    return { errCode: 1, message: "Vui lòng chọn giới tính." };
  }
  const clinic =
    clinicId !== undefined && clinicId !== null && clinicId !== ""
      ? await db.Clinic.findByPk(Number(clinicId))
      : null;
  if (clinicId && !clinic) {
    return { errCode: 3, message: "Không tìm thấy cơ sở y tế." };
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
    image: image || null,
  });

  if (db.Doctor_Infor) {
    await db.Doctor_Infor.create({
      doctorId: doctorUser.id,
      specialtyId: specialtyId ? Number(specialtyId) : null,
      clinicId: clinic?.id || null,
      nameClinic: nameClinic || clinic?.name || "",
      addressClinic: addressClinic || clinic?.address || "",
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
  upsertSpecialty,
  deleteSpecialty,
  upsertClinic,
  deleteClinic,
  getDashboardMetrics,
  getAdminSchedules,
  getAdminInvoices,
  updateInvoicePaymentStatus,
  getAllBookingsForAdmin,
  getAdminBookingSummary,
};

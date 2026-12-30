const db = require("../models");
const { Op } = require("sequelize");
const commissionService = require("./commissionService");

const invalid = (message) => ({ errCode: 1, message });

const normalizePrescriptions = (items) => {
  if (!Array.isArray(items) || items.length === 0) return null;
  const normalized = items.map((item) => ({
    medicineName: String(item?.medicineName || "").trim(),
    usage: String(item?.usage || "").trim(),
    quantity: Number(item?.quantity),
  }));
  if (
    normalized.some(
      (item) =>
        !item.medicineName ||
        item.medicineName.length > 255 ||
        !item.usage ||
        item.usage.length > 255 ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1,
    )
  ) {
    return null;
  }
  return normalized;
};

const getHistoryAttributes = async () => {
  const tableValue = db.History.getTableName();
  const tableName =
    typeof tableValue === "string" ? tableValue : tableValue.tableName;
  const columns = await db.sequelize
    .getQueryInterface()
    .describeTable(tableName);
  return Object.keys(db.History.rawAttributes).filter(
    (attribute) =>
      columns[db.History.rawAttributes[attribute].field || attribute],
  );
};

const completeDoctorVisit = async (
  bookingId,
  payload = {},
  actor = {},
  lang = "vi",
) => {
  const id = Number(bookingId || payload.bookingId);
  if (!Number.isInteger(id) || id < 1) {
    return invalid(lang === "en" ? "Invalid bookingId" : "Mã lịch hẹn không hợp lệ");
  }

  const description = String(payload.description || "").trim();
  const prescriptions = normalizePrescriptions(payload.prescriptions);
  if (!description) {
    return invalid(
      lang === "en"
        ? "Clinical notes are required"
        : "Vui lòng nhập chẩn đoán hoặc ghi chú khám",
    );
  }
  if (!prescriptions) {
    return invalid(
      lang === "en"
        ? "Add at least one valid prescription item"
        : "Vui lòng thêm ít nhất một thuốc hợp lệ vào toa",
    );
  }

  let files = payload.files ?? null;
  if (Array.isArray(files)) files = JSON.stringify(files);
  if (files !== null) files = String(files);
  if (files && files.length > 1_000_000) {
    return invalid(lang === "en" ? "Clinical files are too large" : "Tệp đính kèm quá lớn");
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return {
        errCode: 2,
        message: lang === "en" ? "Booking not found" : "Không tìm thấy lịch hẹn",
      };
    }

    if (
      actor.roleId !== "R1" &&
      (actor.roleId !== "R2" || Number(booking.doctorId) !== Number(actor.id))
    ) {
      await transaction.rollback();
      return {
        errCode: 3,
        message: lang === "en" ? "Forbidden" : "Bạn không có quyền cập nhật lịch hẹn này",
      };
    }
    if (booking.statusId !== "S2" && booking.statusId !== "S3") {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "Only confirmed bookings can be completed"
            : "Chỉ có thể hoàn tất lịch hẹn đã xác nhận",
      };
    }

    let finance = null;
    if (booking.statusId !== "S3") {
      finance = await commissionService.createCompletionFinance(
        booking,
        transaction,
        payload.commissionRate,
        lang,
      );
      if (finance.errCode) {
        await transaction.rollback();
        return finance;
      }
    }

    const historyFields = await getHistoryAttributes();
    const historyData = {
      description,
      diagnosis: String(payload.diagnosis || description).trim(),
      symptoms: String(payload.symptoms || "").trim() || null,
      instructions: String(payload.instructions || "").trim() || null,
      followUpDate: payload.followUpDate || null,
      files,
    };
    for (const key of Object.keys(historyData)) {
      if (!historyFields.includes(key)) delete historyData[key];
    }

    const [history, historyCreated] = await db.History.findOrCreate({
      where: { bookingId: booking.id },
      defaults: {
        bookingId: booking.id,
        patientId: booking.patientId,
        doctorId: booking.doctorId,
        ...historyData,
      },
      transaction,
    });
    if (!historyCreated) {
      await history.update(historyData, { transaction });
    }

    await db.Prescription.destroy({
      where: { bookingId: booking.id },
      transaction,
    });
    const savedPrescriptions = await db.Prescription.bulkCreate(
      prescriptions.map((item) => ({
        ...item,
        bookingId: booking.id,
        patientId: booking.patientId,
        doctorId: booking.doctorId,
      })),
      { transaction },
    );

    if (booking.statusId !== "S3") {
      await booking.update({ statusId: "S3" }, { transaction });
    }
    await transaction.commit();

    return {
      errCode: 0,
      message:
        lang === "en"
          ? "Visit completed and clinical records saved"
          : "Đã hoàn tất khám, lưu bệnh sử và toa thuốc",
      data: {
        booking: booking.get({ plain: true }),
        history: history.get({ plain: true }),
        prescriptions: savedPrescriptions.map((item) => item.get({ plain: true })),
        invoice: finance?.invoice?.get({ plain: true }) || null,
        commission: finance?.commission?.get({ plain: true }) || null,
      },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const getDoctorClinicalRecord = async (bookingId, actor = {}, lang = "vi") => {
  const id = Number(bookingId);
  const booking = await db.Booking.findByPk(id);
  if (!booking) {
    return {
      errCode: 2,
      message: lang === "en" ? "Booking not found" : "Không tìm thấy lịch hẹn",
    };
  }
  if (
    actor.roleId !== "R1" &&
    (actor.roleId !== "R2" || Number(booking.doctorId) !== Number(actor.id))
  ) {
    return { errCode: 3, message: lang === "en" ? "Forbidden" : "Không có quyền truy cập" };
  }
  const [history, prescriptions] = await Promise.all([
    db.History.findOne({
      where: { bookingId: id },
      attributes: await getHistoryAttributes(),
      raw: true,
    }),
    db.Prescription.findAll({
      where: { bookingId: id },
      order: [["id", "ASC"]],
      raw: true,
    }),
  ]);
  return { errCode: 0, data: { booking: booking.get({ plain: true }), history, prescriptions } };
};

const getDoctorExaminedPatients = async (doctorId, query = {}, lang = "vi") => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 10));
  const fromDate = String(query.fromDate || "").trim();
  const toDate = String(query.toDate || "").trim();
  if (
    (fromDate && !/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) ||
    (toDate && !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) ||
    (fromDate && toDate && fromDate > toDate)
  ) {
    return { errCode: 1, message: "Khoảng ngày tìm kiếm không hợp lệ.", data: [] };
  }

  const historyRows = await db.History.findAll({
    where: { doctorId: Number(doctorId) },
    attributes: ["bookingId"],
    raw: true,
  });
  const bookingIds = historyRows.map((item) => Number(item.bookingId)).filter(Boolean);
  const bookingWhere = {
    doctorId: Number(doctorId),
    [Op.or]: [
      { statusId: "S3" },
      ...(bookingIds.length ? [{ id: { [Op.in]: bookingIds } }] : []),
    ],
  };
  if (fromDate) bookingWhere.date = { [Op.gte]: fromDate };
  if (toDate) {
    bookingWhere.date = {
      ...(fromDate ? { [Op.gte]: fromDate } : {}),
      [Op.lte]: toDate,
    };
  }
  const bookings = await db.Booking.findAll({
    where: bookingWhere,
    order: [["date", "DESC"], ["id", "DESC"]],
    raw: true,
  });
  const patientIds = [...new Set(bookings.map((item) => Number(item.patientId)))];
  const [patients, histories, prescriptions, timeCodes] = await Promise.all([
    patientIds.length
      ? db.User.findAll({
          where: { id: { [Op.in]: patientIds } },
          attributes: ["id", "firstName", "lastName", "email", "phoneNumber", "image"],
          raw: true,
        })
      : [],
    db.History.findAll({
      where: { bookingId: { [Op.in]: bookings.map((item) => item.id) } },
      attributes: await getHistoryAttributes(),
      raw: true,
    }),
    db.Prescription.findAll({
      where: { bookingId: { [Op.in]: bookings.map((item) => item.id) } },
      attributes: ["id", "bookingId"],
      raw: true,
    }),
    db.Allcode.findAll({
      where: { type: "TIME" },
      attributes: ["key", "valueVi", "valueEn"],
      raw: true,
    }),
  ]);
  const patientMap = new Map(patients.map((item) => [Number(item.id), item]));
  const historyMap = new Map(histories.map((item) => [Number(item.bookingId), item]));
  const prescriptionCounts = new Map();
  prescriptions.forEach((item) => {
    const key = Number(item.bookingId);
    prescriptionCounts.set(key, (prescriptionCounts.get(key) || 0) + 1);
  });
  const timeMap = new Map(
    timeCodes.map((item) => [
      String(item.key),
      lang === "en"
        ? item.valueEn || item.valueVi || item.key
        : item.valueVi || item.valueEn || item.key,
    ]),
  );
  const search = String(query.search || "").trim().toLowerCase();
  let data = bookings.map((booking) => {
    const patient = patientMap.get(Number(booking.patientId)) || {};
    const history = historyMap.get(Number(booking.id)) || null;
    return {
      ...booking,
      timeLabel: timeMap.get(String(booking.timeType)) || booking.timeType,
      patient: {
        ...patient,
        name:
          booking.patientName ||
          [patient.lastName, patient.firstName].filter(Boolean).join(" "),
        phoneNumber: booking.phoneNumber || patient.phoneNumber || "",
      },
      diagnosis: history?.diagnosis || history?.description || "",
      symptoms: history?.symptoms || "",
      prescriptionCount: prescriptionCounts.get(Number(booking.id)) || 0,
      hasMedicalRecord: Boolean(history),
    };
  });
  if (search) {
    data = data.filter((item) =>
      [
        item.patient.name,
        item.patient.phoneNumber,
        item.patient.email,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search),
    );
  }
  const total = data.length;
  data = data.slice((page - 1) * limit, page * limit);
  return {
    errCode: 0,
    data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

const updateDoctorMedicalRecord = async (
  bookingId,
  payload = {},
  actor = {},
  lang = "vi",
) => {
  const id = Number(bookingId);
  if (!Number.isInteger(id) || id < 1) return invalid("Mã lịch hẹn không hợp lệ.");
  const diagnosis = String(payload.diagnosis || payload.description || "").trim();
  const prescriptions =
    payload.prescriptions === undefined
      ? []
      : Array.isArray(payload.prescriptions) && payload.prescriptions.length === 0
        ? []
        : normalizePrescriptions(payload.prescriptions);
  if (!diagnosis) return invalid("Vui lòng nhập chẩn đoán.");
  if (payload.prescriptions !== undefined && !prescriptions) {
    return invalid("Danh sách thuốc không hợp lệ.");
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return { errCode: 2, message: lang === "en" ? "Booking not found" : "Không tìm thấy lịch hẹn" };
    }
    const existingHistory = await db.History.findOne({
      where: { bookingId: id, doctorId: Number(actor.id) },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (
      actor.roleId !== "R2" ||
      Number(booking.doctorId) !== Number(actor.id) ||
      (booking.statusId !== "S3" && !existingHistory)
    ) {
      await transaction.rollback();
      return { errCode: 3, message: lang === "en" ? "Forbidden" : "Không có quyền sửa hồ sơ này" };
    }

    const historyAttributes = await getHistoryAttributes();
    const values = {
      description: diagnosis,
      diagnosis,
      symptoms: String(payload.symptoms || "").trim() || null,
      instructions: String(payload.instructions || "").trim() || null,
      followUpDate: payload.followUpDate || null,
    };
    for (const key of Object.keys(values)) {
      if (!historyAttributes.includes(key)) delete values[key];
    }
    const [history, created] = await db.History.findOrCreate({
      where: { bookingId: id },
      defaults: {
        bookingId: id,
        patientId: booking.patientId,
        doctorId: booking.doctorId,
        ...values,
      },
      transaction,
    });
    if (!created) await history.update(values, { transaction });

    if (payload.prescriptions !== undefined) {
      await db.Prescription.destroy({ where: { bookingId: id }, transaction });
      if (prescriptions.length) {
        await db.Prescription.bulkCreate(
          prescriptions.map((item) => ({
            ...item,
            bookingId: id,
            patientId: booking.patientId,
            doctorId: booking.doctorId,
          })),
          { transaction },
        );
      }
    }
    await transaction.commit();
    return {
      errCode: 0,
      message: lang === "en" ? "Medical record updated" : "Đã cập nhật hồ sơ khám.",
      data: { booking: booking.get({ plain: true }), history: history.get({ plain: true }) },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const getPatientMedicalRecords = async (patientId) => {
  const histories = await db.History.findAll({
    where: { patientId: Number(patientId) },
    include: [
      {
        model: db.Booking,
        as: "bookingHistoryData",
        required: false,
        attributes: ["id", "date", "timeType", "statusId"],
      },
      {
        model: db.User,
        as: "doctorHistoryData",
        required: false,
        attributes: ["id", "firstName", "lastName"],
      },
    ],
    order: [["createdAt", "DESC"]],
  });
  const prescriptions = await db.Prescription.findAll({
    where: { patientId: Number(patientId) },
    order: [["createdAt", "DESC"]],
    raw: true,
  });
  const prescriptionsByBooking = new Map();
  prescriptions.forEach((item) => {
    const items = prescriptionsByBooking.get(item.bookingId) || [];
    items.push(item);
    prescriptionsByBooking.set(item.bookingId, items);
  });
  return {
    errCode: 0,
    data: histories.map((history) => {
      const item = history.get({ plain: true });
      return {
        ...item,
        prescriptions: prescriptionsByBooking.get(item.bookingId) || [],
      };
    }),
  };
};

module.exports = {
  completeDoctorVisit,
  getDoctorClinicalRecord,
  getDoctorExaminedPatients,
  getPatientMedicalRecords,
  updateDoctorMedicalRecord,
};

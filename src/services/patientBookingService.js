const { Op } = require("sequelize");
const db = require("../models");
const { isAppointmentInFuture } = require("../utils/appointmentTime");

const STATUS_IDS = {
  PENDING: "S1",
  CONFIRMED: "S2",
  DONE: "S3",
  CANCELLED: "S4",
};

const normalizeImage = (image) => {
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
    const header = buffer.subarray(0, 12);
    const mimeType = header
      .subarray(0, 4)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
      ? "image/png"
      : header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
        ? "image/jpeg"
        : header.subarray(0, 3).toString() === "GIF"
          ? "image/gif"
          : header.subarray(8, 12).toString() === "WEBP"
            ? "image/webp"
            : "image/jpeg";
    return `data:${mimeType};base64,${buffer.toString("base64")}`;
  }
  return String(image);
};

const getAvailableAttributes = async (model) => {
  const tableValue = model.getTableName();
  const tableName =
    typeof tableValue === "string" ? tableValue : tableValue.tableName;
  const columns = await db.sequelize
    .getQueryInterface()
    .describeTable(tableName);
  return Object.keys(model.rawAttributes).filter(
    (attribute) =>
      columns[model.rawAttributes[attribute].field || attribute],
  );
};

const getTimeLabels = async (bookings, lang) => {
  const keys = [...new Set(bookings.map((booking) => booking.timeType).filter(Boolean))];
  if (!keys.length) return new Map();
  const allcodes = await db.Allcode.findAll({
    where: { type: "TIME", key: { [Op.in]: keys } },
    attributes: ["key", "valueVi", "valueEn"],
    raw: true,
  });
  return new Map(
    allcodes.map((item) => [
      String(item.key),
      lang === "en"
        ? item.valueEn || item.valueVi || item.key
        : item.valueVi || item.valueEn || item.key,
    ]),
  );
};

const getStatusLabels = async (lang) => {
  const rows = await db.Allcode.findAll({
    where: { type: "STATUS" },
    attributes: ["key", "valueVi", "valueEn"],
    raw: true,
  });
  return new Map(
    rows.map((row) => [
      String(row.key),
      lang === "en"
        ? row.valueEn || row.valueVi || row.key
        : row.valueVi || row.valueEn || row.key,
    ]),
  );
};

const getBookingDecorations = async (bookings, lang) => {
  const [timeLabels, statusLabels] = await Promise.all([
    getTimeLabels(bookings, lang),
    getStatusLabels(lang),
  ]);
  const futureFlags = await Promise.all(
    bookings.map((booking) =>
      isAppointmentInFuture(booking.date, booking.timeType),
    ),
  );
  return bookings.map((booking, index) => ({
    ...booking,
    status: Object.keys(STATUS_IDS).find(
      (key) => STATUS_IDS[key] === String(booking.statusId),
    ) || booking.statusId,
    statusLabel: statusLabels.get(String(booking.statusId)) || booking.statusId,
    timeLabel: timeLabels.get(String(booking.timeType)) || booking.timeType,
    canCancel:
      ["S1", "S2"].includes(String(booking.statusId)) && futureFlags[index],
  }));
};

const getPatientBookings = async (patientId, query = {}, lang = "vi") => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 10));
  const tab = String(query.tab || "all").toLowerCase();
  const status = String(query.status || "").toUpperCase();
  if (!["all", "upcoming", "history"].includes(tab)) {
    return { errCode: 1, message: "Tham số tab không hợp lệ." };
  }
  if (status && !STATUS_IDS[status]) {
    return { errCode: 1, message: "Trạng thái lịch hẹn không hợp lệ." };
  }

  const where = { patientId: Number(patientId) };
  if (status) where.statusId = STATUS_IDS[status];
  if (tab === "upcoming") {
    where[Op.and] = [{ statusId: { [Op.in]: ["S1", "S2"] } }];
  }

  const bookings = await db.Booking.findAll({
    where,
    order: [["date", "DESC"], ["id", "DESC"]],
    raw: true,
  });
  const now = new Date();
  let filtered = bookings;
  if (tab === "upcoming") {
    const futureFlags = await Promise.all(
      bookings.map((booking) =>
        isAppointmentInFuture(booking.date, booking.timeType, undefined, now),
      ),
    );
    filtered = bookings.filter((_, index) => futureFlags[index]);
  }
  if (tab === "history") {
    const futureFlags = await Promise.all(
      bookings.map((booking) =>
        isAppointmentInFuture(booking.date, booking.timeType, undefined, now),
      ),
    );
    const historyRows = bookings.length
      ? await db.History.findAll({
          where: {
            patientId: Number(patientId),
            bookingId: { [Op.in]: bookings.map((booking) => booking.id) },
          },
          attributes: ["bookingId"],
          raw: true,
        })
      : [];
    const bookingIdsWithHistory = new Set(
      historyRows.map((item) => Number(item.bookingId)),
    );
    filtered = bookings.filter(
      (booking, index) =>
        ["S3", "S4"].includes(String(booking.statusId)) ||
        !futureFlags[index] ||
        bookingIdsWithHistory.has(Number(booking.id)),
    );
  }
  const total = filtered.length;
  const pageRows = filtered.slice((page - 1) * limit, page * limit);
  const [data, doctors, doctorInfos] = await Promise.all([
    getBookingDecorations(pageRows, lang),
    pageRows.length
      ? db.User.findAll({
          where: {
            id: { [Op.in]: [...new Set(pageRows.map((item) => item.doctorId))] },
          },
          attributes: ["id", "firstName", "lastName", "image"],
          raw: true,
        })
      : [],
    pageRows.length
      ? db.Doctor_Infor.findAll({
          where: {
            doctorId: { [Op.in]: [...new Set(pageRows.map((item) => item.doctorId))] },
          },
          attributes: ["doctorId", "clinicId", "nameClinic", "addressClinic", "specialtyId"],
          raw: true,
        })
      : [],
  ]);
  const doctorMap = new Map(
    doctors.map((doctor) => [
      Number(doctor.id),
      {
        ...doctor,
        image: normalizeImage(doctor.image),
        name: [doctor.lastName, doctor.firstName].filter(Boolean).join(" "),
      },
    ]),
  );
  const infoMap = new Map(
    doctorInfos.map((info) => [Number(info.doctorId), info]),
  );
  const clinicIds = [...new Set(doctorInfos.map((info) => info.clinicId).filter(Boolean))];
  const clinics = clinicIds.length
    ? await db.Clinic.findAll({
        where: { id: { [Op.in]: clinicIds } },
        attributes: ["id", "name", "address"],
        raw: true,
      })
    : [];
  const clinicMap = new Map(clinics.map((clinic) => [Number(clinic.id), clinic]));
  const enrichedData = data.map((booking) => {
    const info = infoMap.get(Number(booking.doctorId));
    const clinic = clinicMap.get(Number(info?.clinicId)) || {};
    return {
      ...booking,
      doctor: doctorMap.get(Number(booking.doctorId)) || null,
      doctorName: doctorMap.get(Number(booking.doctorId))?.name || "",
      clinicName: clinic.name || info?.nameClinic || "",
      clinicAddress: clinic.address || info?.addressClinic || "",
      specialtyId: info?.specialtyId || null,
    };
  });
  return {
    errCode: 0,
    data: enrichedData,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getPatientBookingDetail = async (patientId, bookingId, lang = "vi") => {
  const id = Number(bookingId);
  if (!Number.isInteger(id) || id < 1) {
    return { errCode: 1, message: "Mã lịch hẹn không hợp lệ." };
  }
  const booking = await db.Booking.findOne({
    where: { id, patientId: Number(patientId) },
    raw: true,
  });
  if (!booking) {
    return {
      errCode: 2,
      message: lang === "en" ? "Booking not found" : "Không tìm thấy lịch hẹn",
    };
  }

  const [doctor, doctorInfo, historyAttributes] = await Promise.all([
    db.User.findByPk(booking.doctorId, {
      attributes: ["id", "firstName", "lastName", "image"],
      raw: true,
    }),
    db.Doctor_Infor.findOne({
      where: { doctorId: booking.doctorId },
      raw: true,
    }),
    getAvailableAttributes(db.History),
  ]);
  const [clinic, specialty, history] = await Promise.all([
    doctorInfo?.clinicId && db.Clinic
      ? db.Clinic.findByPk(doctorInfo.clinicId, { raw: true })
      : null,
    doctorInfo?.specialtyId && db.Specialty
      ? db.Specialty.findByPk(doctorInfo.specialtyId, { raw: true })
      : null,
    db.History.findOne({
      where: { bookingId: id, patientId: Number(patientId) },
      attributes: historyAttributes,
      raw: true,
    }),
  ]);
  const prescriptions = await db.Prescription.findAll({
    where: { bookingId: id, patientId: Number(patientId) },
    order: [["id", "ASC"]],
    raw: true,
  });
  const [decorated] = await getBookingDecorations([booking], lang);
  return {
    errCode: 0,
    data: {
      ...decorated,
      doctor: doctor
        ? {
            ...doctor,
            image: normalizeImage(doctor.image),
            name: [doctor.lastName, doctor.firstName].filter(Boolean).join(" "),
          }
        : null,
      nameClinic: clinic?.name || doctorInfo?.nameClinic || "",
      addressClinic: clinic?.address || doctorInfo?.addressClinic || "",
      specialty: specialty
        ? { id: specialty.id, name: specialty.name }
        : null,
      medicalRecord: history
        ? {
            ...history,
            diagnosis: history.diagnosis || history.description || "",
            symptoms: history.symptoms || "",
            instructions: history.instructions || "",
            followUpDate: history.followUpDate || null,
            prescriptions,
          }
        : null,
    },
  };
};

const cancelPatientBooking = async (patientId, bookingId, lang = "vi") => {
  const id = Number(bookingId);
  if (!Number.isInteger(id) || id < 1) {
    return { errCode: 1, message: "Mã lịch hẹn không hợp lệ." };
  }
  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findOne({
      where: { id, patientId: Number(patientId) },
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
    if (!["S1", "S2"].includes(String(booking.statusId))) {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "Only pending or confirmed appointments can be cancelled."
            : "Chỉ có thể hủy lịch đang chờ hoặc đã xác nhận.",
      };
    }
    if (
      !(await isAppointmentInFuture(
        booking.date,
        booking.timeType,
        transaction,
      ))
    ) {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "An appointment that has started or passed cannot be cancelled."
            : "Không thể hủy lịch đã tới giờ hoặc đã qua.",
      };
    }

    const slot = await db.Schedule.findOne({
      where: {
        doctorId: booking.doctorId,
        date: booking.date,
        timeType: booking.timeType,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (slot) {
      await slot.update(
        {
          currentNumber: Math.max(0, (Number(slot.currentNumber) || 0) - 1),
        },
        { transaction },
      );
    }

    const bookingUpdates = { statusId: "S4" };
    const refundRequired =
      booking.paymentStatus === "PAID" || booking.depositStatus === "PAID";
    if (booking.depositStatus === "PAID") {
      bookingUpdates.depositStatus = "REFUND_PENDING";
    }
    if (refundRequired && db.Booking.rawAttributes?.paymentStatus) {
      bookingUpdates.paymentStatus = "REFUND_PENDING";
    }
    if (refundRequired) {
      const invoice = await db.Invoice.findOne({
        where: { bookingId: booking.id },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (invoice) {
        await invoice.update(
          { paymentStatusKey: "REFUND_PENDING" },
          { transaction },
        );
      }
    }
    await booking.update(bookingUpdates, { transaction });
    await transaction.commit();
    return {
      errCode: 0,
      message: lang === "en" ? "Booking cancelled" : "Đã hủy lịch hẹn.",
      data: {
        id: booking.id,
        statusId: "S4",
        depositStatus: bookingUpdates.depositStatus || booking.depositStatus,
        paymentStatus: bookingUpdates.paymentStatus || booking.paymentStatus,
        refundRequired,
      },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

module.exports = {
  getPatientBookings,
  getPatientBookingDetail,
  cancelPatientBooking,
};

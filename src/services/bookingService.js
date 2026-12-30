const crypto = require("crypto");
const { Op } = require("sequelize");
const db = require("../models");
const paymentService = require("./paymentService");
const { isAppointmentInFuture } = require("../utils/appointmentTime");

const DEFAULT_DEPOSIT_RATE = 30;

const TIME_SLOT_LABELS = {
  T1: "08:00 - 09:00",
  T2: "09:00 - 10:00",
  T3: "10:00 - 11:00",
  T4: "11:00 - 12:00",
  T5: "13:30 - 14:30",
  T6: "14:30 - 15:30",
  T7: "15:30 - 16:30",
  T8: "16:30 - 17:30",
};

const MESSAGES = {
  missingFields: {
    vi: "Vui lòng nhập đầy đủ thông tin đặt lịch (bác sĩ, ngày khám, khung giờ, họ tên, số điện thoại)",
    en: "Missing required booking fields (doctor, date, timeType, patientName, phoneNumber)",
  },
  invalidTimeType: {
    vi: "Khung giờ (timeType) không tồn tại trong hệ thống",
    en: "Invalid timeType slot",
  },
  missingFee: {
    vi: "Chưa có giá khám cho bác sĩ này để tính tiền đặt chỗ 30%",
    en: "Consultation fee is not configured for this doctor to calculate 30% deposit",
  },
  noScheduleSlot: {
    vi: "Bác sĩ chưa mở khung giờ này trong ngày đã chọn",
    en: "Doctor has not opened this time slot on the selected date",
  },
  slotFull: {
    vi: "Khung giờ này đã đạt số lượng bệnh nhân tối đa",
    en: "This time slot has reached maximum patient capacity",
  },
  slotInPast: {
    vi: "Không thể đặt lịch vào ca đã qua hoặc đã tới giờ.",
    en: "Cannot book a slot that has already started.",
  },
  duplicatePatientSlot: {
    vi: "Bạn đã đặt khung giờ này với bác sĩ trong ngày đã chọn",
    en: "You have already booked this time slot with this doctor on the selected date",
  },
  createSuccess: {
    vi: "Đặt lịch khám thành công",
    en: "Appointment booked successfully",
  },
  bookingNotFound: {
    vi: "Không tìm thấy lịch hẹn",
    en: "Booking not found",
  },
  missingPaymentRef: {
    vi: "Thiếu mã giao dịch thanh toán",
    en: "Missing payment reference",
  },
  confirmDepositSuccess: {
    vi: "Xác nhận thanh toán tiền giữ chỗ thành công",
    en: "Deposit payment confirmed successfully",
  },
  cancelSuccess: {
    vi: "Yêu cầu hủy lịch đã được ghi nhận",
    en: "Booking cancellation recorded",
  },
};

const getMsg = (key, lang = "vi") => {
  const safeLang = lang === "en" ? "en" : "vi";
  return MESSAGES[key]?.[safeLang] || MESSAGES[key]?.vi || "";
};

const canManageBooking = (booking, actor, token) => {
  if (actor?.roleId === "R1") return true;
  if (
    actor?.roleId === "R3" &&
    Number(actor.id) === Number(booking.patientId)
  ) {
    return true;
  }
  return Boolean(token && booking.token && String(token) === booking.token);
};

const calcThirtyPercent = (consultationFee, rate = DEFAULT_DEPOSIT_RATE) => {
  const fee = Number(consultationFee) || 0;
  const pct = Number(rate) > 0 ? Number(rate) : DEFAULT_DEPOSIT_RATE;
  const depositAmount = Math.round((fee * pct) / 100);
  const remainingAmount = Math.max(0, fee - depositAmount);
  return { fee, pct, depositAmount, remainingAmount };
};

const releaseFailedPaymentBooking = async (bookingId) => {
  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(bookingId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (booking && booking.paymentStatus === "PENDING" && booking.statusId === "S1") {
      await booking.update(
        { statusId: "S4", paymentStatus: "FAILED" },
        { transaction },
      );
      if (db.Schedule) {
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
              currentNumber: Math.max(
                0,
                (Number(slot.currentNumber) || 0) - 1,
              ),
            },
            { transaction },
          );
        }
      }
    }
    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

// Tìm hoặc tạo user bệnh nhân khi người dùng đặt lịch không đăng nhập
const resolvePatientId = async (data = {}, transaction) => {
  if (data.patientId) {
    return Number(data.patientId);
  }

  if (!db.User) {
    return null;
  }

  const cleanPhone = String(data.phoneNumber || "").trim();
  const cleanEmail = String(data.email || "").trim();
  const fullName = String(
    data.patientName || data.fullName || "Bệnh nhân",
  ).trim();

  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const firstName = nameParts.length > 1 ? nameParts.pop() : fullName;
  const lastName = nameParts.join(" ") || "";

  const conditions = [];
  if (cleanEmail) conditions.push({ email: cleanEmail });
  if (cleanPhone && db.User.rawAttributes?.phoneNumber) {
    conditions.push({ phoneNumber: cleanPhone });
  }

  let existingUser = null;
  if (conditions.length > 0) {
    existingUser = await db.User.findOne({
      where: { [Op.or]: conditions },
      transaction,
    });
  }

  if (existingUser) {
    return existingUser.id;
  }

  const fallbackEmail =
    cleanEmail ||
    `guest_${cleanPhone || Date.now()}_${crypto.randomBytes(2).toString("hex")}@bookingcare.local`;

  const newUserPayload = {
    email: fallbackEmail,
    password: crypto.randomBytes(12).toString("hex"),
    firstName,
    lastName,
  };

  if (db.User.rawAttributes?.phoneNumber && cleanPhone) {
    newUserPayload.phoneNumber = cleanPhone;
  }
  if (db.User.rawAttributes?.address && data.address) {
    newUserPayload.address = String(data.address).trim();
  }
  if (db.User.rawAttributes?.gender && data.gender) {
    newUserPayload.gender = data.gender === "F" ? false : true;
  }
  if (db.User.rawAttributes?.roleId) {
    newUserPayload.roleId = "R3";
  }

  const createdUser = await db.User.create(newUserPayload, { transaction });
  return createdUser.id;
};

const createBooking = async (data = {}, lang = "vi") => {
  const { doctorId, date, timeType, reason, editBookingId } = data;
  if (editBookingId) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Use the reschedule endpoint to change an existing booking"
          : "Hãy dùng API dời lịch để thay đổi lịch hẹn hiện có",
    };
  }
  const patientName = String(data.patientName || data.fullName || "").trim();
  const phoneNumber = String(data.phoneNumber || "").trim();

  if (!doctorId || !date || !timeType || !patientName || !phoneNumber) {
    return {
      errCode: 1,
      message: getMsg("missingFields", lang),
    };
  }

  const cleanDoctorId = Number(doctorId);
  const cleanDate = String(date).trim();
  const cleanTimeType = String(timeType).trim();

  // 0. Kiểm tra timeType có tồn tại trong Allcodes (type = 'TIME') nếu bảng có dữ liệu
  if (db.Allcode) {
    const timeCode = await db.Allcode.findOne({
      where: {
        key: cleanTimeType,
        type: "TIME",
      },
      raw: true,
    });

    if (!timeCode && !TIME_SLOT_LABELS[cleanTimeType]) {
      return {
        errCode: 5,
        message: getMsg("invalidTimeType", lang),
      };
    }
  }

  // 1. Lấy giá khám & tỷ lệ cọc (mặc định 30%) từ Doctor_Infor nếu có
  let fee = 500000;
  let rate = DEFAULT_DEPOSIT_RATE;

  if (db.Doctor_Infor) {
    const doctorInfor = await db.Doctor_Infor.findOne({
      where: { doctorId: cleanDoctorId },
      raw: true,
    });
    if (doctorInfor) {
      if (Number(doctorInfor.consultationFee) > 0) {
        fee = Number(doctorInfor.consultationFee);
      }
      if (Number(doctorInfor.depositRate) > 0) {
        rate = Number(doctorInfor.depositRate);
      }
    }
  }

  if (fee <= 0) {
    return {
      errCode: 2,
      message: getMsg("missingFee", lang),
    };
  }

  const { depositAmount, remainingAmount } = calcThirtyPercent(fee, rate);
  const paymentMethod = String(data.paymentMethod || "PAY_AT_CLINIC").toUpperCase();
  const paymentProvider =
    paymentMethod === "ONLINE"
      ? String(data.paymentProvider || "").toUpperCase()
      : "NONE";
  if (!["PAY_AT_CLINIC", "ONLINE"].includes(paymentMethod)) {
    return { errCode: 1, message: "Hình thức thanh toán không hợp lệ." };
  }
  if (
    paymentMethod === "ONLINE" &&
    !["VNPAY", "MOMO", "VIETQR"].includes(paymentProvider)
  ) {
    return { errCode: 1, message: "Vui lòng chọn cổng thanh toán online." };
  }
  if (paymentMethod === "ONLINE") {
    try {
      paymentService.assertProviderConfigured(paymentProvider);
    } catch (error) {
      return {
        errCode: 7,
        message: error.message || "Cổng thanh toán chưa được cấu hình.",
      };
    }
  }
  const token = crypto.randomBytes(16).toString("hex");

  const bookingPayload = {
    statusId: "S1",
    doctorId: cleanDoctorId,
    date: cleanDate,
    timeType: cleanTimeType,
    token,
    consultationFee: fee,
    depositRate: rate,
    depositAmount,
    depositStatus: "UNPAID",
    paymentMethod,
    paymentProvider,
    paymentStatus: paymentMethod === "ONLINE" ? "PENDING" : "UNPAID",
    amount: fee,
  };

  const extraFields = {
    reason: reason ? String(reason).trim() : "",
    patientName,
    phoneNumber,
    birthYear: data.birthYear ? String(data.birthYear).trim() : "",
    gender: data.gender || "M",
    province: data.province || "",
    district: data.district || "",
    address: data.address ? String(data.address).trim() : "",
    additionalPatients: data.additionalPatients
      ? String(data.additionalPatients).trim()
      : "",
    paymentMethod,
    bookingFor: data.bookingFor || "SELF",
  };

  Object.entries(extraFields).forEach(([key, val]) => {
    if (db.Booking.rawAttributes?.[key]) {
      bookingPayload[key] = val;
    }
  });

  const transaction = await db.sequelize.transaction();
  let bookingRecord;
  let cleanPatientId;
  try {
    if (!(await isAppointmentInFuture(cleanDate, cleanTimeType, transaction))) {
      await transaction.rollback();
      return {
        errCode: 6,
        message: getMsg("slotInPast", lang),
      };
    }

    let matchedSchedule = null;
    if (db.Schedule) {
      matchedSchedule = await db.Schedule.findOne({
        where: {
          doctorId: cleanDoctorId,
          date: cleanDate,
          timeType: cleanTimeType,
          isActive: true,
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!matchedSchedule) {
        await transaction.rollback();
        return {
          errCode: 3,
          message: getMsg("noScheduleSlot", lang),
        };
      }

      const currentNum = Number(matchedSchedule.currentNumber) || 0;
      const maxNum =
        matchedSchedule.maxNumber !== null &&
        matchedSchedule.maxNumber !== undefined
          ? Number(matchedSchedule.maxNumber)
          : null;

      if (maxNum !== null && maxNum > 0 && currentNum >= maxNum) {
        await transaction.rollback();
        return {
          errCode: 4,
          message: getMsg("slotFull", lang),
        };
      }
    }

    cleanPatientId = await resolvePatientId(data, transaction);
    if (!cleanPatientId) {
      await transaction.rollback();
      return {
        errCode: 1,
        message: "Không thể xác định thông tin bệnh nhân",
      };
    }
    bookingPayload.patientId = cleanPatientId;

    const duplicateBooking = await db.Booking.findOne({
      where: {
        doctorId: cleanDoctorId,
        patientId: cleanPatientId,
        date: cleanDate,
        timeType: cleanTimeType,
        statusId: { [Op.ne]: "S4" },
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (duplicateBooking) {
      await transaction.rollback();
      return {
        errCode: 4,
        message: getMsg("duplicatePatientSlot", lang),
      };
    }

    bookingRecord = await db.Booking.create(bookingPayload, { transaction });
    if (matchedSchedule) {
      await matchedSchedule.update(
        { currentNumber: (Number(matchedSchedule.currentNumber) || 0) + 1 },
        { transaction },
      );
    }
    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }

  const plain = bookingRecord.get({ plain: true });
  let checkout = {};
  if (paymentMethod === "ONLINE") {
    try {
      checkout = await paymentService.createCheckout(plain, {
        clientIp: data.clientIp,
      });
    } catch (error) {
      console.error("Create online payment checkout failed:", {
        bookingId: plain.id,
        provider: paymentProvider,
        message: error.message,
      });
      await releaseFailedPaymentBooking(plain.id);
      return {
        errCode: 7,
        message:
          "Không thể khởi tạo thanh toán online lúc này. Lịch chưa được giữ; vui lòng thử lại hoặc thanh toán tại cơ sở.",
      };
    }
  }

  return {
    errCode: 0,
    message: getMsg("createSuccess", lang),
    lang: lang === "en" ? "en" : "vi",
    data: {
      ...plain,
      patientName: plain.patientName || patientName,
      phoneNumber: plain.phoneNumber || phoneNumber,
      remainingAmountAtClinic: remainingAmount,
      ...checkout,
    },
  };
};

const getBookingDetail = async (id, lang = "vi", actor = null, token = "") => {
  if (!id) {
    return {
      errCode: 1,
      message: getMsg("bookingNotFound", lang),
    };
  }

  const booking = await db.Booking.findOne({
    where: { id: Number(id) },
    raw: true,
  });

  if (!booking) {
    return {
      errCode: 2,
      message: getMsg("bookingNotFound", lang),
    };
  }
  if (!canManageBooking(booking, actor, token)) {
    return {
      errCode: 3,
      message:
        lang === "en"
          ? "You are not allowed to view this booking"
          : "Bạn không có quyền xem lịch hẹn này",
    };
  }

  let doctor = null;
  if (db.User && booking.doctorId) {
    doctor = await db.User.findOne({
      where: { id: booking.doctorId },
      attributes: { exclude: ["password"] },
      raw: true,
    });
  }

  let doctorInfor = null;
  if (db.Doctor_Infor && booking.doctorId) {
    doctorInfor = await db.Doctor_Infor.findOne({
      where: { doctorId: booking.doctorId },
      raw: true,
    });
  }

  let patient = null;
  if (db.User && booking.patientId) {
    patient = await db.User.findOne({
      where: { id: booking.patientId },
      attributes: { exclude: ["password"] },
      raw: true,
    });
  }

  const doctorName = doctor
    ? [doctor.lastName, doctor.firstName].filter(Boolean).join(" ") ||
      doctor.email
    : `Bác sĩ #${booking.doctorId}`;

  const patientName =
    booking.patientName ||
    (patient
      ? [patient.lastName, patient.firstName].filter(Boolean).join(" ")
      : "") ||
    `Bệnh nhân #${booking.patientId}`;

  return {
    errCode: 0,
    message: "OK",
    data: {
      ...booking,
      patientName,
      phoneNumber: booking.phoneNumber || patient?.phoneNumber || "",
      doctorName,
      clinicName: doctorInfor?.nameClinic || "Phòng khám chuyên khoa",
      clinicAddress: doctorInfor?.addressClinic || "TP. Hồ Chí Minh",
      specialtyId: doctorInfor?.specialtyId || null,
      timeLabel: TIME_SLOT_LABELS[booking.timeType] || booking.timeType,
      paymentInstructions: paymentService.getPaymentInstructions(booking),
    },
  };
};

const cancelBooking = async (id, lang = "vi", actor = null, token = "") => {
  if (!id) {
    return {
      errCode: 1,
      message: getMsg("bookingNotFound", lang),
    };
  }

  const transaction = await db.sequelize.transaction();
  let booking;
  try {
    booking = await db.Booking.findByPk(Number(id), {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return {
        errCode: 2,
        message: getMsg("bookingNotFound", lang),
      };
    }
    if (!canManageBooking(booking, actor, token)) {
      await transaction.rollback();
      return {
        errCode: 3,
        message:
          lang === "en"
            ? "You are not allowed to cancel this booking"
            : "Bạn không có quyền hủy lịch hẹn này",
      };
    }
    if (booking.statusId === "S3") {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "A completed appointment cannot be cancelled"
            : "Không thể hủy lịch hẹn đã hoàn tất",
      };
    }
    if (booking.statusId !== "S4") {
      const update = { statusId: "S4" };
      const needsRefund =
        booking.paymentStatus === "PAID" || booking.depositStatus === "PAID";
      if (booking.depositStatus === "PAID") {
        update.depositStatus = "REFUND_PENDING";
      }
      if (needsRefund && db.Booking.rawAttributes?.paymentStatus) {
        update.paymentStatus = "REFUND_PENDING";
      }
      if (needsRefund) {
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
      await booking.update(update, { transaction });
      if (db.Schedule && booking.doctorId && booking.date && booking.timeType) {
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
              currentNumber: Math.max(
                0,
                (Number(slot.currentNumber) || 0) - 1,
              ),
            },
            { transaction },
          );
        }
      }
    }
    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }

  let specialtyId = null;
  if (db.Doctor_Infor && booking.doctorId) {
    const info = await db.Doctor_Infor.findOne({
      where: { doctorId: booking.doctorId },
      raw: true,
    });
    specialtyId = info?.specialtyId || null;
  }

  return {
    errCode: 0,
    message: getMsg("cancelSuccess", lang),
    data: {
      id: booking.id,
      statusId: "S4",
      specialtyId,
      depositStatus: booking.depositStatus,
      paymentStatus: booking.paymentStatus,
      refundRequired:
        booking.paymentStatus === "REFUND_PENDING" ||
        booking.depositStatus === "REFUND_PENDING",
    },
  };
};

const rescheduleBooking = async (
  id,
  payload = {},
  lang = "vi",
  actor = null,
) => {
  const date = String(payload.date || "").trim();
  const timeType = String(payload.timeType || "").trim();
  if (!id || !date || !timeType) {
    return {
      errCode: 1,
      message: lang === "en" ? "Booking, date and time are required" : "Thiếu mã lịch hẹn, ngày hoặc khung giờ",
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      errCode: 1,
      message: lang === "en" ? "Invalid date" : "Ngày khám không hợp lệ",
    };
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(Number(id), {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return { errCode: 2, message: getMsg("bookingNotFound", lang) };
    }
    if (!canManageBooking(booking, actor, payload.token)) {
      await transaction.rollback();
      return {
        errCode: 3,
        message: lang === "en" ? "You are not allowed to reschedule this booking" : "Bạn không có quyền dời lịch hẹn này",
      };
    }
    if (!["S1", "S2"].includes(booking.statusId)) {
      await transaction.rollback();
      return {
        errCode: 4,
        message: lang === "en" ? "This booking cannot be rescheduled" : "Lịch hẹn này không thể dời",
      };
    }
    if (booking.date === date && booking.timeType === timeType) {
      await transaction.rollback();
      return {
        errCode: 0,
        message: lang === "en" ? "Booking unchanged" : "Lịch hẹn không thay đổi",
        data: booking.get({ plain: true }),
      };
    }

    if (!(await isAppointmentInFuture(date, timeType, transaction))) {
      await transaction.rollback();
      return {
        errCode: 9,
        message:
          lang === "en"
            ? "Cannot reschedule to a slot that has already started."
            : "Không thể dời lịch vào ca đã qua hoặc đã tới giờ.",
      };
    }

    const nextSlot = await db.Schedule.findOne({
      where: { doctorId: booking.doctorId, date, timeType, isActive: true },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!nextSlot) {
      await transaction.rollback();
      return {
        errCode: 5,
        message: lang === "en" ? "The selected time is not available" : "Khung giờ đã chọn không khả dụng",
      };
    }
    if (Number(nextSlot.currentNumber) >= Number(nextSlot.maxNumber)) {
      await transaction.rollback();
      return {
        errCode: 6,
        message: lang === "en" ? "The selected time slot is full" : "Khung giờ đã chọn đã kín chỗ",
      };
    }

    const duplicate = await db.Booking.findOne({
      where: {
        id: { [Op.ne]: booking.id },
        patientId: booking.patientId,
        doctorId: booking.doctorId,
        date,
        timeType,
        statusId: { [Op.ne]: "S4" },
      },
      transaction,
    });
    if (duplicate) {
      await transaction.rollback();
      return {
        errCode: 7,
        message: getMsg("duplicatePatientSlot", lang),
      };
    }

    const oldSlot = await db.Schedule.findOne({
      where: {
        doctorId: booking.doctorId,
        date: booking.date,
        timeType: booking.timeType,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!oldSlot) {
      await transaction.rollback();
      return {
        errCode: 8,
        message: lang === "en" ? "The current slot was not found" : "Không tìm thấy khung giờ hiện tại",
      };
    }
    if (oldSlot.id !== nextSlot.id) {
      await oldSlot.update(
        { currentNumber: Math.max(0, Number(oldSlot.currentNumber) - 1) },
        { transaction },
      );
      await nextSlot.update(
        { currentNumber: Number(nextSlot.currentNumber) + 1 },
        { transaction },
      );
    }
    await booking.update({ date, timeType }, { transaction });
    await transaction.commit();
    return {
      errCode: 0,
      message: lang === "en" ? "Booking rescheduled" : "Đã dời lịch hẹn",
      data: booking.get({ plain: true }),
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const confirmBookingDeposit = async (payload = {}, lang = "vi") => {
  const { bookingId, paymentMethod, paymentRef } = payload;

  if (!bookingId) {
    return {
      errCode: 1,
      message: getMsg("bookingNotFound", lang),
    };
  }

  if (!paymentRef || !String(paymentRef).trim()) {
    return {
      errCode: 2,
      message: getMsg("missingPaymentRef", lang),
    };
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(Number(bookingId), {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return {
        errCode: 3,
        message: getMsg("bookingNotFound", lang),
      };
    }
    if (booking.depositStatus === "PAID") {
      await transaction.rollback();
      return {
        errCode:
          booking.paymentRef === String(paymentRef).trim() ? 0 : 4,
        message:
          booking.paymentRef === String(paymentRef).trim()
            ? getMsg("confirmDepositSuccess", lang)
            : lang === "en"
              ? "A deposit has already been confirmed for this booking"
              : "Lịch hẹn này đã được xác nhận thanh toán tiền cọc",
        data: booking.get({ plain: true }),
      };
    }
    if (booking.statusId !== "S1") {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "Only pending bookings can have a deposit confirmed"
            : "Chỉ lịch hẹn đang chờ mới được xác nhận tiền cọc",
      };
    }

    const normalizedPaymentRef = String(paymentRef).trim();
    const normalizedPaymentMethod = String(
      paymentMethod || "BANK_TRANSFER",
    ).trim();
    await booking.update(
      {
        depositStatus: "PAID",
        statusId: "S2",
        paymentMethod: normalizedPaymentMethod,
        paymentRef: normalizedPaymentRef,
        paidAt: new Date(),
      },
      { transaction },
    );

    const paymentStatusKey =
      Number(booking.depositAmount) >= Number(booking.consultationFee)
        ? "PAID"
        : "PARTIAL";
    const [invoice, invoiceCreated] = await db.Invoice.findOrCreate({
      where: { bookingId: booking.id },
      defaults: {
        bookingId: booking.id,
        totalAmount: Number(booking.consultationFee) || 0,
        paymentMethodKey: normalizedPaymentMethod,
        paymentStatusKey,
        transactionId: normalizedPaymentRef,
      },
      transaction,
    });
    if (!invoiceCreated) {
      await invoice.update(
        {
          totalAmount: Number(booking.consultationFee) || 0,
          paymentMethodKey: normalizedPaymentMethod,
          paymentStatusKey,
          transactionId: normalizedPaymentRef,
        },
        { transaction },
      );
    }

    await transaction.commit();
    return {
      errCode: 0,
      message: getMsg("confirmDepositSuccess", lang),
      lang: lang === "en" ? "en" : "vi",
      data: { ...booking.get({ plain: true }), invoice: invoice.get({ plain: true }) },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const getScheduleDoctorByDate = async (doctorId, date, lang = "vi") => {
  if (!doctorId || !date) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Missing required parameters: doctorId, date"
          : "Thiếu tham số bắt buộc: doctorId, date",
      data: [],
    };
  }

  const cleanDoctorId = Number(doctorId);
  const cleanDate = String(date).trim();

  if (!db.Schedule) {
    return {
      errCode: 0,
      message: "OK",
      data: [],
    };
  }

  const schedules = await db.Schedule.findAll({
    where: {
      doctorId: cleanDoctorId,
      date: cleanDate,
    },
    include: db.Allcode
      ? [
          {
            model: db.Allcode,
            as: "timeTypeData",
            attributes: ["key", "valueVi", "valueEn"],
            required: false,
          },
        ]
      : [],
    order: [["timeType", "ASC"]],
  });

  const data = schedules.map((item) => {
    const plain = item.get({ plain: true });
    const key = String(plain.timeType || "").trim();
    const currentNumber = Number(plain.currentNumber) || 0;
    const maxNumber =
      plain.maxNumber !== null && plain.maxNumber !== undefined
        ? Number(plain.maxNumber)
        : null;

    const allcodeLabel =
      lang === "en"
        ? plain.timeTypeData?.valueEn || plain.timeTypeData?.valueVi
        : plain.timeTypeData?.valueVi || plain.timeTypeData?.valueEn;

    const isFull =
      maxNumber !== null && maxNumber > 0 && currentNumber >= maxNumber;

    return {
      id: plain.id,
      doctorId: plain.doctorId,
      date: plain.date,
      timeType: key,
      label: allcodeLabel || TIME_SLOT_LABELS[key] || key,
      currentNumber,
      maxNumber,
      isFull,
    };
  });
  const getScheduleDoctorByDate = async (doctorId, date, lang = "vi") => {
    if (!doctorId || !date) {
      return {
        errCode: 1,
        message:
          lang === "en"
            ? "Missing required parameters: doctorId, date"
            : "Thiếu tham số bắt buộc: doctorId, date",
        data: [],
      };
    }

    const cleanDoctorId = Number(doctorId);
    const cleanDate = String(date).trim();

    // 1. Luôn lấy danh sách khung giờ chuẩn từ bảng Allcodes (type = 'TIME')
    let timeSlotsFromAllcode = [];
    if (db.Allcode) {
      timeSlotsFromAllcode = await db.Allcode.findAll({
        where: { type: "TIME" },
        order: [["id", "ASC"]],
        raw: true,
      });
    }

    // 2. Lấy lịch bác sĩ đã đăng ký cho ngày đó từ bảng Schedules
    const scheduleMap = new Map();
    if (db.Schedule) {
      const schedules = await db.Schedule.findAll({
        where: {
          doctorId: cleanDoctorId,
          date: cleanDate,
        },
        raw: true,
      });

      schedules.forEach((row) => {
        const key = String(row.timeType || "").trim();
        if (key) {
          scheduleMap.set(key, row);
        }
      });
    }

    // Nếu bảng Allcodes có dữ liệu type = 'TIME', dùng làm danh sách gốc; nếu rỗng mới fallback
    const baseList =
      timeSlotsFromAllcode.length > 0
        ? timeSlotsFromAllcode.map((codeRow) => {
            const key = String(codeRow.key).trim();
            const label =
              lang === "en"
                ? codeRow.valueEn || codeRow.valueVi
                : codeRow.valueVi || codeRow.valueEn;
            return {
              key,
              label: label || TIME_SLOT_LABELS[key] || key,
            };
          })
        : Object.entries(TIME_SLOT_LABELS).map(([key, label]) => ({
            key,
            label,
          }));

    const data = baseList.map((slot) => {
      const matched = scheduleMap.get(slot.key);
      const isOpened = Boolean(matched);
      const currentNumber = isOpened ? Number(matched.currentNumber) || 0 : 0;
      const maxNumber =
        isOpened &&
        matched.maxNumber !== null &&
        matched.maxNumber !== undefined
          ? Number(matched.maxNumber)
          : null;

      const isFull =
        isOpened &&
        maxNumber !== null &&
        maxNumber > 0 &&
        currentNumber >= maxNumber;
      const isSelectable = isOpened && !isFull;

      let statusText = "";
      if (!isOpened) {
        statusText = lang === "en" ? "Not opened" : "Chưa mở";
      } else if (isFull) {
        statusText = lang === "en" ? "Full" : "Đã đầy";
      }

      return {
        scheduleId: matched?.id || null,
        doctorId: cleanDoctorId,
        date: cleanDate,
        timeType: slot.key,
        label: slot.label,
        isOpened,
        isFull,
        isSelectable,
        statusText,
        currentNumber,
        maxNumber,
      };
    });

    return {
      errCode: 0,
      message: "OK",
      data,
    };
  };
  return {
    errCode: 0,
    message: "OK",
    data,
  };
};

module.exports = {
  createBooking,
  getBookingDetail,
  cancelBooking,
  rescheduleBooking,
  getScheduleDoctorByDate,
  confirmBookingDeposit,
  calcThirtyPercent,
};

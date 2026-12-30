const db = require("../models");

const DEFAULT_COMMISSION_RATE = 30;

const MESSAGES = {
  missingBookingId: {
    vi: "Thiếu mã lịch hẹn (bookingId)",
    en: "Missing bookingId",
  },
  bookingNotFound: {
    vi: "Không tìm thấy lịch hẹn",
    en: "Booking not found",
  },
  notConfirmedBooking: {
    vi: "Chỉ có thể hoàn tất lịch hẹn đã xác nhận (S2)",
    en: "Only confirmed bookings (S2) can be completed",
  },
  invalidCommissionRate: {
    vi: "Tỷ lệ hoa hồng phải lớn hơn 0 và nhỏ hơn 100",
    en: "Commission rate must be greater than 0 and less than 100",
  },
  completeSuccess: {
    vi: "Hoàn tất khám và ghi nhận hoa hồng thành công",
    en: "Appointment completed and commission recorded successfully",
  },
  getListSuccess: {
    vi: "Lấy danh sách hoa hồng thành công",
    en: "Fetched commissions successfully",
  },
};

const getMsg = (key, lang = "vi") =>
  MESSAGES[key]?.[lang === "en" ? "en" : "vi"] || MESSAGES[key]?.vi || "";

const getCommissionRate = (inputRate, lang) => {
  if (inputRate === undefined || inputRate === null || inputRate === "") {
    return DEFAULT_COMMISSION_RATE;
  }
  const rate = Number(inputRate);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 100) {
    return null;
  }
  return rate;
};

const createCompletionFinance = async (booking, transaction, inputRate, lang) => {
  const rate = getCommissionRate(inputRate, lang);
  if (rate === null) {
    return {
      errCode: 4,
      message: getMsg("invalidCommissionRate", lang),
    };
  }

  const baseAmount = Number(booking.consultationFee) || 0;
  const commissionAmount = Math.round((baseAmount * rate) / 100);
  const invoiceModel = db.Invoice;
  const commissionModel = db.Commission;
  const invoicePaymentMethod =
    booking.paymentMethod === "ONLINE"
      ? booking.paymentProvider || "ONLINE"
      : booking.paymentMethod || "PAY_AT_CLINIC";
  const invoicePaymentStatus =
    booking.paymentStatus === "PAID" ? "PAID" : "PENDING";
  const [invoice] = await invoiceModel.findOrCreate({
    where: { bookingId: booking.id },
    defaults: {
      bookingId: booking.id,
      totalAmount: baseAmount,
      paymentMethodKey: invoicePaymentMethod,
      paymentStatusKey: invoicePaymentStatus,
      transactionId: booking.transactionRef || booking.paymentRef || null,
    },
    transaction,
  });

  const [commission] = await commissionModel.findOrCreate({
    where: { bookingId: booking.id },
    defaults: {
      bookingId: booking.id,
      doctorId: booking.doctorId,
      invoiceId: invoice.id,
      baseAmount,
      totalAmount: baseAmount,
      commissionRate: rate,
      commissionAmount,
      platformFee: commissionAmount,
      doctorAmount: Math.max(0, baseAmount - commissionAmount),
      status: "PENDING",
    },
    transaction,
  });

  if (commission.invoiceId !== invoice.id) {
    await commission.update({ invoiceId: invoice.id }, { transaction });
  }

  return { errCode: 0, invoice, commission, baseAmount, rate };
};

const completeBookingAndCreateCommission = async (
  payload = {},
  lang = "vi",
) => {
  const bookingId = Number(payload.bookingId);
  if (!Number.isInteger(bookingId) || bookingId < 1) {
    return { errCode: 1, message: getMsg("missingBookingId", lang) };
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(bookingId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return { errCode: 2, message: getMsg("bookingNotFound", lang) };
    }

    if (booking.statusId !== "S2" && booking.statusId !== "S3") {
      await transaction.rollback();
      return { errCode: 3, message: getMsg("notConfirmedBooking", lang) };
    }

    const finance = await createCompletionFinance(
      booking,
      transaction,
      payload.commissionRate,
      lang,
    );
    if (finance.errCode) {
      await transaction.rollback();
      return finance;
    }

    if (booking.statusId !== "S3") {
      await booking.update({ statusId: "S3" }, { transaction });
    }
    await transaction.commit();

    const commission = finance.commission.get({ plain: true });
    return {
      errCode: 0,
      message: getMsg("completeSuccess", lang),
      lang: lang === "en" ? "en" : "vi",
      data: {
        booking: booking.get({ plain: true }),
        invoice: finance.invoice.get({ plain: true }),
        commission,
        summary: {
          baseAmount: finance.baseAmount,
          commissionRate: finance.rate,
          commissionAmount: Number(commission.commissionAmount) || 0,
          remainingAmountAtClinic: Math.max(
            0,
            finance.baseAmount - (Number(commission.commissionAmount) || 0),
          ),
        },
      },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const getCommissionsByDoctor = async (doctorId, lang = "vi") => {
  const where = doctorId ? { doctorId: Number(doctorId) } : {};
  const rows = await db.Commission.findAll({
    where,
    order: [["id", "DESC"]],
    raw: true,
  });
  const totalCommission = rows.reduce(
    (sum, item) => sum + (Number(item.commissionAmount) || 0),
    0,
  );
  return {
    errCode: 0,
    message: getMsg("getListSuccess", lang),
    lang: lang === "en" ? "en" : "vi",
    data: { items: rows, totalCommission },
  };
};

module.exports = {
  completeBookingAndCreateCommission,
  createCompletionFinance,
  getCommissionsByDoctor,
};

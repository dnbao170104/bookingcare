const { Op } = require("sequelize");
const db = require("../models");
const {
  getTimeTypeStartMinutes,
  isPastDate,
  isSlotPastOrCurrent,
  normalizeDateOnly,
  parseStartMinutes,
} = require("../utils/appointmentTime");

const DEFAULT_MAX_NUMBER = 10;

const MESSAGES = {
  missingBulkFields: {
    vi: "Thiếu thông tin tạo lịch khám (doctorId, date, schedules)",
    en: "Missing schedule fields (doctorId, date, schedules)",
  },
  invalidSchedules: {
    vi: "Danh sách khung giờ schedules phải là một mảng không rỗng",
    en: "Schedules must be a non-empty array",
  },
  bulkCreateSuccess: {
    vi: "Tạo khung giờ khám thành công",
    en: "Created doctor schedules successfully",
  },
  missingQueryFields: {
    vi: "Vui lòng truyền đầy đủ doctorId và date",
    en: "Please provide both doctorId and date",
  },
  getScheduleSuccess: {
    vi: "Lấy lịch khám theo ngày thành công",
    en: "Fetched schedule by date successfully",
  },
  scheduleBusyWarning: {
    vi: "Đã lưu lịch. Một số ca bận vẫn có bệnh nhân đã đặt nên được khóa và giữ nguyên dữ liệu.",
    en: "Schedule saved. Busy slots with existing bookings were locked and their booking data was preserved.",
  },
  bookingNotFound: {
    vi: "Không tìm thấy lịch hẹn",
    en: "Booking not found",
  },
  invalidStatus: {
    vi: "Trạng thái lịch hẹn không hợp lệ",
    en: "Invalid booking status",
  },
  updateStatusSuccess: {
    vi: "Cập nhật trạng thái lịch hẹn thành công",
    en: "Updated booking status successfully",
  },
};

const getMsg = (key, lang = "vi") => {
  const safeLang = lang === "en" ? "en" : "vi";
  return MESSAGES[key]?.[safeLang] || MESSAGES[key]?.vi || "";
};

// Tạo lịch khám hàng loạt cho bác sĩ trong 1 ngày
const bulkCreateSchedule = async (data, lang = "vi") => {
  const { doctorId, date, schedules } = data;
  const maxNumber = Number(data.maxNumber) || 1;

  if (!doctorId || !date || !schedules) {
    return {
      errCode: 1,
      message: getMsg("missingBulkFields", lang),
    };
  }

  if (!Array.isArray(schedules) || schedules.length === 0) {
    return {
      errCode: 2,
      message: getMsg("invalidSchedules", lang),
    };
  }

  const normalizedDate = String(date).trim();

  // Lọc bỏ các khung giờ đã tồn tại cho bác sĩ trong ngày đó
  const existingRows = await db.Schedule.findAll({
    where: {
      doctorId,
      date: normalizedDate,
    },
    attributes: ["timeType"],
    raw: true,
  });

  const existingTimeTypes = new Set(existingRows.map((row) => row.timeType));

  const toCreate = schedules
    .map((item) => {
      const timeType = typeof item === "string" ? item : item?.timeType;
      if (!timeType || existingTimeTypes.has(timeType)) return null;
      return {
        doctorId,
        date: normalizedDate,
        timeType: String(timeType).trim(),
        currentNumber: 0,
        maxNumber:
          typeof item === "object" && item?.maxNumber
            ? Number(item.maxNumber)
            : maxNumber,
      };
    })
    .filter(Boolean);

  if (toCreate.length > 0) {
    await db.Schedule.bulkCreate(toCreate);
  }

  return {
    errCode: 0,
    message: getMsg("bulkCreateSuccess", lang),
    createdCount: toCreate.length,
    skippedCount: schedules.length - toCreate.length,
  };
};

const ensureAllTimeSlotsExist = async (doctorId, date, transaction) => {
  const timeCodes = await db.Allcode.findAll({
    where: { type: "TIME" },
    attributes: ["key", "valueVi", "valueEn"],
    order: [["key", "ASC"]],
    raw: true,
    transaction,
  });
  const existingRows = await db.Schedule.findAll({
    where: { doctorId, date },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  const scheduleByTimeType = new Map(
    existingRows.map((schedule) => [String(schedule.timeType), schedule]),
  );

  for (const code of timeCodes) {
    const key = String(code.key);
    if (!scheduleByTimeType.has(key)) {
      const schedule = await db.Schedule.create(
        {
          doctorId,
          date,
          timeType: key,
          currentNumber: 0,
          maxNumber: DEFAULT_MAX_NUMBER,
          isActive: true,
        },
        { transaction },
      );
      scheduleByTimeType.set(key, schedule);
    }
  }

  return { timeCodes, scheduleByTimeType };
};

const getDoctorScheduleForDate = async (doctorId, date, lang = "vi") => {
  if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) {
    return {
      errCode: 1,
      message: getMsg("missingQueryFields", lang),
      data: [],
    };
  }
  const transaction = await db.sequelize.transaction();
  try {
    const { timeCodes, scheduleByTimeType } = await ensureAllTimeSlotsExist(
      Number(doctorId),
      String(date),
      transaction,
    );
    const data = [];
    for (const code of timeCodes) {
      const schedule = scheduleByTimeType.get(String(code.key));
      const startMinutes =
        parseStartMinutes(code.valueVi) ?? parseStartMinutes(code.valueEn);
      data.push({
        id: schedule.id,
        scheduleId: schedule.id,
        doctorId: schedule.doctorId,
        date: schedule.date,
        timeType: schedule.timeType,
        currentNumber: Number(schedule.currentNumber) || 0,
        maxNumber: Number(schedule.maxNumber) || DEFAULT_MAX_NUMBER,
        isOpened: schedule.isActive !== false,
        isActive: schedule.isActive !== false,
        isPast: isSlotPastOrCurrent(date, startMinutes),
        label:
          lang === "en"
            ? code.valueEn || code.valueVi || code.key
            : code.valueVi || code.valueEn || code.key,
        timeTypeData: {
          key: code.key,
          valueVi: code.valueVi,
          valueEn: code.valueEn,
          value:
            lang === "en"
              ? code.valueEn || code.valueVi || code.key
              : code.valueVi || code.valueEn || code.key,
        },
      });
    }
    await transaction.commit();
    return {
      errCode: 0,
      message: getMsg("getScheduleSuccess", lang),
      lang: lang === "en" ? "en" : "vi",
      data,
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const saveDoctorSchedule = async (data = {}, lang = "vi") => {
  const { doctorId, date, slots } = data;
  if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "A doctor and valid date are required."
          : "Vui lòng chọn bác sĩ và ngày hợp lệ.",
    };
  }
  if (!Array.isArray(slots)) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Slots must be an array."
          : "Danh sách ca khám không hợp lệ.",
    };
  }

  const normalizedDate = String(date);
  const selectedSlots = new Map();
  for (const slot of slots) {
    const timeType = String(
      typeof slot === "string" ? slot : slot?.timeType || slot?.key || "",
    ).trim();
    if (!timeType || selectedSlots.has(timeType)) {
      return {
        errCode: 1,
        message:
          lang === "en"
            ? "The selected slot list contains an invalid or duplicate slot."
            : "Danh sách ca mở có mã không hợp lệ hoặc bị trùng.",
      };
    }
    selectedSlots.set(
      timeType,
      typeof slot === "object" ? Number(slot.maxNumber) : DEFAULT_MAX_NUMBER,
    );
  }

  const transaction = await db.sequelize.transaction();
  try {
    const { timeCodes, scheduleByTimeType } = await ensureAllTimeSlotsExist(
      Number(doctorId),
      normalizedDate,
      transaction,
    );
    const allowedTimeTypes = new Set(timeCodes.map((code) => String(code.key)));
    for (const timeType of selectedSlots.keys()) {
      if (!allowedTimeTypes.has(timeType)) {
        await transaction.rollback();
        return {
          errCode: 1,
          message:
            lang === "en"
              ? `Unknown time slot: ${timeType}`
              : `Không tìm thấy mã ca khám ${timeType}.`,
        };
      }
    }

    const busySlots = [];
    for (const code of timeCodes) {
      const timeType = String(code.key);
      const schedule = scheduleByTimeType.get(timeType);
      const wantsActive = selectedSlots.has(timeType);
      const currentNumber = Number(schedule.currentNumber) || 0;
      const requestedMax = selectedSlots.get(timeType);
      const maxNumber =
        Number.isFinite(requestedMax) && requestedMax > 0
          ? Math.max(currentNumber, requestedMax)
          : Number(schedule.maxNumber) || DEFAULT_MAX_NUMBER;

      if (!wantsActive && currentNumber > 0) busySlots.push(timeType);
      await schedule.update(
        {
          isActive: wantsActive,
          maxNumber,
        },
        { transaction },
      );
    }
    await transaction.commit();

    return {
      errCode: 0,
      message:
        busySlots.length > 0
          ? getMsg("scheduleBusyWarning", lang)
          : lang === "en"
            ? "All appointment slots have been saved."
            : "Đã lưu trạng thái tất cả ca khám.",
      busySlots,
      data: {
        date: normalizedDate,
        openedCount: selectedSlots.size,
        closedCount: timeCodes.length - selectedSlots.size,
      },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

// Lấy danh sách khung giờ khả dụng của bác sĩ theo ngày
const getScheduleByDate = async (doctorId, date, lang = "vi") => {
  const normalizedDate = normalizeDateOnly(date);
  if (!doctorId || !normalizedDate) {
    return {
      errCode: 1,
      message: getMsg("missingQueryFields", lang),
      data: [],
    };
  }

  if (isPastDate(normalizedDate)) {
    return {
      errCode: 0,
      message: getMsg("getScheduleSuccess", lang),
      lang: lang === "en" ? "en" : "vi",
      data: [],
      availabilityState: "past_date",
    };
  }

  const scheduleTable = db.Schedule.getTableName();
  const scheduleColumns = await db.sequelize
    .getQueryInterface()
    .describeTable(
      typeof scheduleTable === "string"
        ? scheduleTable
        : scheduleTable.tableName,
    );
  const activeColumn = db.Schedule.rawAttributes.isActive?.field || "isActive";
  const scheduleAttributes = Object.keys(db.Schedule.rawAttributes).filter(
    (attribute) =>
      scheduleColumns[db.Schedule.rawAttributes[attribute].field || attribute],
  );
  const where = {
    doctorId,
    [Op.or]: [
      { date: normalizedDate },
      { date: { [Op.like]: `${normalizedDate}%` } },
    ],
  };
  if (scheduleColumns[activeColumn]) {
    where[Op.and] = [
      {
        [Op.or]: [
          { isActive: true },
          { isActive: 1 },
          { isActive: null },
        ],
      },
    ];
  }

  const rows = await db.Schedule.findAll({
    attributes: scheduleAttributes,
    where,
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
    order: [["id", "ASC"]],
  });

  const data = [];
  let filteredPastCount = 0;
  let invalidTimeCount = 0;
  for (const row of rows) {
    const plain = row.get({ plain: true });
    const startMinutes =
      parseStartMinutes(plain.timeTypeData?.valueVi) ??
      parseStartMinutes(plain.timeTypeData?.valueEn) ??
      (await getTimeTypeStartMinutes(plain.timeType));
    if (startMinutes === null) {
      invalidTimeCount += 1;
      continue;
    }
    if (isSlotPastOrCurrent(normalizedDate, startMinutes)) {
      filteredPastCount += 1;
      continue;
    }
    if (plain.timeTypeData) {
      plain.timeTypeData.value =
        lang === "en" ? plain.timeTypeData.valueEn : plain.timeTypeData.valueVi;
    }
    plain.isOpened = true;
    plain.isActive = plain.isActive !== false && plain.isActive !== 0;
    plain.isSelectable =
      Number(plain.currentNumber) < Number(plain.maxNumber);
    plain.isFull = !plain.isSelectable;
    data.push(plain);
  }

  return {
    errCode: 0,
    message: getMsg("getScheduleSuccess", lang),
    lang: lang === "en" ? "en" : "vi",
    data,
    availabilityState:
      data.length > 0
        ? "available"
        : rows.length > 0 && filteredPastCount === rows.length
          ? "no_future_slots"
          : invalidTimeCount > 0
            ? "invalid_time_config"
            : "no_open_slots",
    filteredPastCount,
  };
};

// Cập nhật trạng thái Booking (VD: S3 hoàn tất khám, S4 hủy lịch) + xử lý tiền cọc 30%
const updateBookingStatus = async (payload, lang = "vi") => {
  const { bookingId, statusId, depositAction } = payload;
  // REFUNDED must only be set after an actual refund has been processed.

  if (!bookingId || !statusId) {
    return {
      errCode: 1,
      message: getMsg("invalidStatus", lang),
    };
  }
  const normalizedStatusId = String(statusId).trim();
  if (!["S2", "S4"].includes(normalizedStatusId)) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Use the clinical completion endpoint for S3; other status changes are not allowed here."
          : "Dùng API hoàn tất khám để chuyển S3; trạng thái khác không được hỗ trợ ở đây.",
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
        errCode: 2,
        message: getMsg("bookingNotFound", lang),
      };
    }

    const isAllowedTransition =
      (normalizedStatusId === "S2" && ["S1", "S2"].includes(booking.statusId)) ||
      (normalizedStatusId === "S4" && ["S1", "S2", "S4"].includes(booking.statusId));
    if (!isAllowedTransition) {
      await transaction.rollback();
      return {
        errCode: 3,
        message:
          lang === "en"
            ? "This appointment cannot transition to the requested status"
            : "Không thể chuyển lịch hẹn sang trạng thái đã chọn",
      };
    }

    const updateData = { statusId: normalizedStatusId };
    if (
      depositAction &&
      ["UNPAID", "PAID", "REFUND_PENDING", "REFUNDED", "FORFEITED"].includes(
        depositAction,
      )
    ) {
      updateData.depositStatus = depositAction;
    }
    if (normalizedStatusId === "S4") {
      if (booking.depositStatus === "PAID") {
        updateData.depositStatus = "REFUND_PENDING";
      }
      if (
        booking.paymentStatus === "PAID" &&
        db.Booking.rawAttributes?.paymentStatus
      ) {
        updateData.paymentStatus = "REFUND_PENDING";
      }
    }
    if (
      normalizedStatusId === "S4" &&
      (updateData.depositStatus === "REFUND_PENDING" ||
        updateData.paymentStatus === "REFUND_PENDING") &&
      db.Invoice
    ) {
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

    const previousStatus = booking.statusId;
    await booking.update(updateData, { transaction });
    if (
      normalizedStatusId === "S4" &&
      previousStatus !== "S4" &&
      db.Schedule
    ) {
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
    await transaction.commit();

    return {
      errCode: 0,
      message: getMsg("updateStatusSuccess", lang),
      data: booking.get({ plain: true }),
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

module.exports = {
  bulkCreateSchedule,
  getDoctorScheduleForDate,
  getScheduleByDate,
  saveDoctorSchedule,
  updateBookingStatus,
};

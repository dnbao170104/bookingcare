const bookingService = require("../services/bookingService");
const bookingSchedulerService = require("../services/bookingSchedulerService");

const resolveLang = (req) =>
  req.lang || req.query.lang || req.headers["accept-language"] || "vi";

const handleCreateBooking = async (req, res) => {
  try {
    const lang = resolveLang(req);
    const payload = {
      ...req.body,
      patientId: req.authUser?.roleId === "R3" ? req.authUser.id : null,
      clientIp: req.ip,
    };
    const result = await bookingService.createBooking(payload, lang);
    const statusCode =
      result.errCode === 0 ? 201 : result.errCode === 7 ? 503 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Create booking error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        resolveLang(req) === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleVerifyBooking = async (req, res) => {
  try {
    const result = await bookingSchedulerService.verifyBookingByToken(
      req.query.bookingId,
      req.query.token,
    );
    const statusCode =
      result.errCode === 0
        ? 200
        : result.errCode === 2
          ? 404
          : result.errCode === 5
            ? 410
            : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Verify booking error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        resolveLang(req) === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleGetBookingDetail = async (req, res) => {
  try {
    const lang = resolveLang(req);
    const { id } = req.query;
    const result = await bookingService.getBookingDetail(
      id,
      lang,
      req.authUser,
      req.query.token,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : result.errCode === 3 ? 403 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Get booking detail error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        resolveLang(req) === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleCancelBooking = async (req, res) => {
  try {
    const lang = resolveLang(req);
    const { id, token } = req.body;
    const result = await bookingService.cancelBooking(
      id,
      lang,
      req.authUser,
      token,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : result.errCode === 3 ? 403 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Cancel booking error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        resolveLang(req) === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleConfirmDeposit = async (req, res) => {
  try {
    const lang = resolveLang(req);
    const result = await bookingService.confirmBookingDeposit(req.body, lang);
    const statusCode = result.errCode === 0 ? 200 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Confirm deposit error:", error);
    return res.status(500).json({
      errCode: -1,
      message:
        resolveLang(req) === "en"
          ? "Internal server error"
          : "Lỗi máy chủ nội bộ",
    });
  }
};

const handleRescheduleBooking = async (req, res) => {
  try {
    const result = await bookingService.rescheduleBooking(
      req.params.id,
      req.body,
      resolveLang(req),
      req.authUser,
    );
    const statusCode =
      result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : result.errCode === 3 ? 403 : 400;
    return res.status(statusCode).json(result);
  } catch (error) {
    console.error("Reschedule booking error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể dời lịch hẹn",
    });
  }
};

module.exports = {
  handleCreateBooking,
  handleVerifyBooking,
  handleGetBookingDetail,
  handleCancelBooking,
  handleConfirmDeposit,
  handleRescheduleBooking,
};

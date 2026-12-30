"use strict";

const crypto = require("crypto");
const http = require("http");
const https = require("https");
const { URL } = require("url");
const { Op } = require("sequelize");
const db = require("../models");

const PAYMENT_API_BASE_URL = () => {
  const configured = process.env.PAYMENT_API_BASE_URL || process.env.PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, "");
  return `http://localhost:${process.env.PORT || 8080}/api`;
};

const getClientUrl = () =>
  String(process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");

const getConfigurationError = (provider) => {
  const requiredByProvider = {
    VNPAY: ["VNPAY_TMN_CODE", "VNPAY_HASH_SECRET"],
    MOMO: ["MOMO_PARTNER_CODE", "MOMO_ACCESS_KEY", "MOMO_SECRET_KEY"],
    VIETQR: [
      "VIETQR_BANK_ID",
      "VIETQR_ACCOUNT_NO",
      "VIETQR_WEBHOOK_SECRET",
    ],
  };
  const required = requiredByProvider[provider];
  if (!required) return "Cổng thanh toán không hợp lệ.";
  const missing = required.filter((key) => !String(process.env[key] || "").trim());
  if (
    process.env.NODE_ENV === "production" &&
    !String(process.env.PAYMENT_API_BASE_URL || process.env.PUBLIC_API_URL || "").trim()
  ) {
    missing.push("PAYMENT_API_BASE_URL");
  }
  if (process.env.NODE_ENV === "production" && provider === "VNPAY") {
    if (!String(process.env.VNPAY_PAYMENT_URL || "").trim()) {
      missing.push("VNPAY_PAYMENT_URL");
    }
  }
  if (process.env.NODE_ENV === "production" && provider === "MOMO") {
    if (!String(process.env.MOMO_CREATE_URL || "").trim()) {
      missing.push("MOMO_CREATE_URL");
    }
  }
  return missing.length
    ? `Chưa cấu hình thanh toán ${provider}: ${missing.join(", ")}.`
    : "";
};

const assertProviderConfigured = (provider) => {
  const message = getConfigurationError(provider);
  if (message) {
    const error = new Error(message);
    error.code = "PAYMENT_NOT_CONFIGURED";
    throw error;
  }
};

const getApiUrl = (path) => `${PAYMENT_API_BASE_URL()}${path}`;

const formatVietnamDateTime = (date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
};

const encodeVnpayParams = (params) =>
  Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== "")
    .sort()
    .map(
      (key) =>
        `${key}=${encodeURIComponent(String(params[key])).replace(/%20/g, "+")}`,
    )
    .join("&");

const createVnpayCheckout = (booking, clientIp) => {
  const amount = Math.round(Number(booking.amount));
  const params = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode: process.env.VNPAY_TMN_CODE,
    vnp_Amount: amount * 100,
    vnp_CurrCode: "VND",
    vnp_TxnRef: String(booking.id),
    vnp_OrderInfo: `Thanh toan lich kham BookingCare #${booking.id}`,
    vnp_OrderType: "other",
    vnp_Locale: "vn",
    vnp_ReturnUrl: getApiUrl("/payments/vnpay/return"),
    vnp_IpAddr: String(clientIp || "127.0.0.1").replace(/^::ffff:/, ""),
    vnp_CreateDate: formatVietnamDateTime(new Date()),
  };
  const signData = encodeVnpayParams(params);
  const secureHash = crypto
    .createHmac("sha512", process.env.VNPAY_HASH_SECRET)
    .update(signData, "utf8")
    .digest("hex");
  const paymentUrl =
    process.env.VNPAY_PAYMENT_URL ||
    "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
  return {
    paymentUrl: `${paymentUrl}?${signData}&vnp_SecureHash=${secureHash}`,
  };
};

const requestJson = (target, payload) =>
  new Promise((resolve, reject) => {
    const url = new URL(target);
    const transport = url.protocol === "https:" ? https : http;
    const body = JSON.stringify(payload);
    const request = transport.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
        timeout: 15000,
      },
      (response) => {
        let responseBody = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          responseBody += chunk;
        });
        response.on("end", () => {
          let parsed;
          try {
            parsed = JSON.parse(responseBody);
          } catch {
            reject(new Error("Cổng thanh toán trả về dữ liệu không hợp lệ."));
            return;
          }
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error(parsed.message || "Không thể khởi tạo thanh toán."));
            return;
          }
          resolve(parsed);
        });
      },
    );
    request.on("timeout", () => request.destroy(new Error("Cổng thanh toán hết thời gian phản hồi.")));
    request.on("error", reject);
    request.end(body);
  });

const createMomoCheckout = async (booking) => {
  const amount = String(Math.round(Number(booking.amount)));
  const partnerCode = process.env.MOMO_PARTNER_CODE;
  const accessKey = process.env.MOMO_ACCESS_KEY;
  const requestId = `BC${booking.id}${Date.now()}`;
  const orderId = `BC-${booking.id}-${crypto.randomBytes(4).toString("hex")}`;
  const orderInfo = `Thanh toan lich kham BookingCare #${booking.id}`;
  const redirectUrl = `${getClientUrl()}/booking-success/${booking.id}?token=${encodeURIComponent(booking.token || "")}`;
  const ipnUrl = getApiUrl("/payments/momo/ipn");
  const requestType = process.env.MOMO_REQUEST_TYPE || "captureWallet";
  const extraData = "";
  const rawSignature = [
    `accessKey=${accessKey}`,
    `amount=${amount}`,
    `extraData=${extraData}`,
    `ipnUrl=${ipnUrl}`,
    `orderId=${orderId}`,
    `orderInfo=${orderInfo}`,
    `partnerCode=${partnerCode}`,
    `redirectUrl=${redirectUrl}`,
    `requestId=${requestId}`,
    `requestType=${requestType}`,
  ].join("&");
  const signature = crypto
    .createHmac("sha256", process.env.MOMO_SECRET_KEY)
    .update(rawSignature, "utf8")
    .digest("hex");
  const response = await requestJson(
    process.env.MOMO_CREATE_URL ||
      "https://test-payment.momo.vn/v2/gateway/api/create",
    {
      partnerCode,
      accessKey,
      requestId,
      amount,
      orderId,
      orderInfo,
      redirectUrl,
      ipnUrl,
      requestType,
      extraData,
      lang: "vi",
      signature,
    },
  );
  if (Number(response.resultCode) !== 0 || !response.payUrl) {
    throw new Error(response.message || "MoMo không thể tạo liên kết thanh toán.");
  }
  return { paymentUrl: response.payUrl };
};

const createVietQrInstructions = (booking) => {
  const bankId = String(process.env.VIETQR_BANK_ID || "").trim();
  const accountNo = String(process.env.VIETQR_ACCOUNT_NO || "").trim();
  const accountName = String(process.env.VIETQR_ACCOUNT_NAME || "").trim();
  const reference = `BC${booking.id}`;
  return {
    provider: "VIETQR",
    bankId,
    accountNo,
    accountName,
    amount: Number(booking.amount),
    reference,
  };
};

const createCheckout = async (booking, { clientIp } = {}) => {
  const provider = String(booking.paymentProvider || "").toUpperCase();
  assertProviderConfigured(provider);
  if (provider === "VNPAY") return createVnpayCheckout(booking, clientIp);
  if (provider === "MOMO") return createMomoCheckout(booking);
  if (provider === "VIETQR") {
    return { paymentInstructions: createVietQrInstructions(booking) };
  }
  throw new Error("Cổng thanh toán không được hỗ trợ.");
};

const getPaymentInstructions = (booking) => {
  if (
    booking?.paymentProvider !== "VIETQR" ||
    booking?.paymentStatus !== "PENDING" ||
    getConfigurationError("VIETQR")
  ) {
    return null;
  }
  return createVietQrInstructions(booking);
};

const isValidSignature = (expected, supplied) => {
  const signature = String(supplied || "").toLowerCase();
  if (!/^[a-f0-9]+$/.test(signature) || signature.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(signature, "hex"),
  );
};

const verifyVnpaySignature = (query) => {
  const secureHash = String(query.vnp_SecureHash || "");
  const params = {};
  Object.keys(query)
    .filter(
      (key) =>
        key.startsWith("vnp_") &&
        key !== "vnp_SecureHash" &&
        key !== "vnp_SecureHashType",
    )
    .forEach((key) => {
      if (typeof query[key] === "string") params[key] = query[key];
    });
  const signData = encodeVnpayParams(params);
  const expected = crypto
    .createHmac("sha512", process.env.VNPAY_HASH_SECRET || "")
    .update(signData, "utf8")
    .digest("hex");
  return isValidSignature(expected, secureHash);
};

const verifyMomoSignature = (payload) => {
  const fields = [
    "accessKey",
    "amount",
    "extraData",
    "message",
    "orderId",
    "orderInfo",
    "orderType",
    "partnerCode",
    "payType",
    "requestId",
    "responseTime",
    "resultCode",
    "transId",
  ];
  const rawSignature = fields
    .map((key) => `${key}=${payload[key] === undefined ? "" : payload[key]}`)
    .join("&");
  const expected = crypto
    .createHmac("sha256", process.env.MOMO_SECRET_KEY || "")
    .update(rawSignature, "utf8")
    .digest("hex");
  return isValidSignature(expected, payload.signature);
};

const settlePayment = async ({
  provider,
  bookingId,
  amount,
  transactionRef,
  succeeded,
}) => {
  if (!Number.isInteger(Number(bookingId)) || Number(bookingId) < 1) {
    return { errCode: 1, message: "Mã lịch hẹn trong callback không hợp lệ." };
  }
  const normalizedRef = String(transactionRef || "").trim();
  if (!normalizedRef || normalizedRef.length > 255) {
    return { errCode: 1, message: "Mã giao dịch trong callback không hợp lệ." };
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(Number(bookingId), {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return { errCode: 2, message: "Không tìm thấy lịch hẹn." };
    }
    if (
      booking.paymentMethod !== "ONLINE" ||
      booking.paymentProvider !== provider
    ) {
      await transaction.rollback();
      return { errCode: 3, message: "Giao dịch không khớp cổng thanh toán của lịch hẹn." };
    }
    const reusedTransaction = await db.Booking.findOne({
      where: {
        id: { [Op.ne]: booking.id },
        transactionRef: normalizedRef,
      },
      attributes: ["id"],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (reusedTransaction) {
      await transaction.rollback();
      return { errCode: 5, message: "Mã giao dịch đã được dùng cho lịch hẹn khác." };
    }
    const expectedAmount = Math.round(
      Number(booking.amount || booking.consultationFee) || 0,
    );
    if (!expectedAmount || Math.round(Number(amount)) !== expectedAmount) {
      await transaction.rollback();
      return { errCode: 4, message: "Số tiền giao dịch không khớp lịch hẹn." };
    }

    const currentStatus = String(booking.paymentStatus || "PENDING");
    const finalStatuses = ["PAID", "REFUND_PENDING", "REFUNDED", "FAILED"];
    if (finalStatuses.includes(currentStatus)) {
      if (String(booking.transactionRef || "") === normalizedRef) {
        await transaction.rollback();
        return {
          errCode: 0,
          message: "Giao dịch đã được xử lý trước đó.",
          data: {
            bookingId: booking.id,
            token: booking.token,
            paymentStatus: currentStatus,
          },
        };
      }
      await transaction.rollback();
      return { errCode: 5, message: "Lịch hẹn đã có kết quả thanh toán khác." };
    }

    const paymentStatus = succeeded
      ? booking.statusId === "S4"
        ? "REFUND_PENDING"
        : "PAID"
      : "FAILED";
    const update = {
      paymentStatus,
      transactionRef: normalizedRef,
      paymentRef: normalizedRef,
      paidAt: succeeded ? new Date() : null,
    };
    if (!succeeded && booking.statusId === "S1") {
      update.statusId = "S4";
      if (db.Booking.rawAttributes?.cancelReason) {
        update.cancelReason = "Thanh toán online thất bại.";
      }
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
    await booking.update(
      update,
      { transaction },
    );
    await transaction.commit();
    return {
      errCode: 0,
      message: succeeded ? "Thanh toán đã được ghi nhận." : "Giao dịch thanh toán thất bại.",
      data: {
        bookingId: booking.id,
        token: booking.token,
        paymentStatus,
      },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const handleVnpayCallback = async (query = {}) => {
  if (!process.env.VNPAY_HASH_SECRET || !verifyVnpaySignature(query)) {
    return { errCode: 6, message: "Chữ ký VNPay không hợp lệ." };
  }
  const bookingId = String(query.vnp_TxnRef || "");
  const amount = Number(query.vnp_Amount) / 100;
  const succeeded =
    String(query.vnp_ResponseCode) === "00" &&
    String(query.vnp_TransactionStatus) === "00";
  return settlePayment({
    provider: "VNPAY",
    bookingId,
    amount,
    transactionRef: query.vnp_TransactionNo,
    succeeded,
  });
};

const handleMomoCallback = async (payload = {}) => {
  if (!process.env.MOMO_SECRET_KEY || !verifyMomoSignature(payload)) {
    return { errCode: 6, message: "Chữ ký MoMo không hợp lệ." };
  }
  const match = String(payload.orderId || "").match(/^BC-(\d+)-[a-f0-9]+$/i);
  if (!match) return { errCode: 1, message: "Mã lịch hẹn MoMo không hợp lệ." };
  return settlePayment({
    provider: "MOMO",
    bookingId: match[1],
    amount: payload.amount,
    transactionRef: payload.transId,
    succeeded: Number(payload.resultCode) === 0,
  });
};

const handleVietQrWebhook = async (payload = {}, suppliedSignature = "") => {
  const bookingId = String(payload.bookingId || "");
  const amount = String(payload.amount || "");
  const transactionRef = String(payload.transactionRef || "");
  const transferReference = String(payload.reference || "").trim().toUpperCase();
  const status = String(payload.status || "").toUpperCase();
  // The configured bank aggregator must HMAC these fields in this exact order.
  const canonical = [
    bookingId,
    amount,
    transactionRef,
    transferReference,
    status,
  ].join("|");
  const expected = crypto
    .createHmac("sha256", process.env.VIETQR_WEBHOOK_SECRET || "")
    .update(canonical, "utf8")
    .digest("hex");
  if (
    !process.env.VIETQR_WEBHOOK_SECRET ||
    !isValidSignature(expected, suppliedSignature)
  ) {
    return { errCode: 6, message: "Chữ ký VietQR không hợp lệ." };
  }
  if (status !== "PAID") {
    return { errCode: 1, message: "Webhook VietQR không báo thanh toán thành công." };
  }
  if (!transferReference.includes(`BC${bookingId}`.toUpperCase())) {
    return { errCode: 1, message: "Nội dung chuyển khoản không khớp mã lịch hẹn." };
  }
  return settlePayment({
    provider: "VIETQR",
    bookingId,
    amount,
    transactionRef,
    succeeded: true,
  });
};

const createMomoIpnAcknowledgement = (payload, result) => {
  const acknowledgement = {
    partnerCode: payload.partnerCode,
    requestId: payload.requestId,
    orderId: payload.orderId,
    resultCode: result.errCode === 0 ? 0 : 1,
    message: result.errCode === 0 ? "Confirm Success" : result.message,
    responseTime: Date.now(),
    extraData: payload.extraData || "",
  };
  const rawSignature = [
    `accessKey=${process.env.MOMO_ACCESS_KEY || ""}`,
    `extraData=${acknowledgement.extraData}`,
    `message=${acknowledgement.message}`,
    `orderId=${acknowledgement.orderId || ""}`,
    `partnerCode=${acknowledgement.partnerCode || ""}`,
    `requestId=${acknowledgement.requestId || ""}`,
    `responseTime=${acknowledgement.responseTime}`,
    `resultCode=${acknowledgement.resultCode}`,
  ].join("&");
  acknowledgement.signature = crypto
    .createHmac("sha256", process.env.MOMO_SECRET_KEY || "")
    .update(rawSignature, "utf8")
    .digest("hex");
  return acknowledgement;
};

module.exports = {
  assertProviderConfigured,
  createCheckout,
  getPaymentInstructions,
  handleVnpayCallback,
  handleMomoCallback,
  handleVietQrWebhook,
  createMomoIpnAcknowledgement,
};

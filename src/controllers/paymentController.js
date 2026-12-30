"use strict";

const paymentService = require("../services/paymentService");

const handleVnpayIpn = async (req, res) => {
  try {
    const result = await paymentService.handleVnpayCallback(req.query);
    if (result.errCode === 0) {
      return res.status(200).json({ RspCode: "00", Message: "Confirm Success" });
    }
    const responseCode =
      result.errCode === 4 ? "04" : result.errCode === 2 ? "01" : "97";
    return res.status(200).json({
      RspCode: responseCode,
      Message: result.message || "Payment callback rejected",
    });
  } catch (error) {
    console.error("VNPay IPN processing error:", error);
    return res.status(500).json({ RspCode: "99", Message: "Processing error" });
  }
};

const handleVnpayReturn = async (req, res) => {
  try {
    const result = await paymentService.handleVnpayCallback(req.query);
    if (result.errCode !== 0 || !result.data?.bookingId) {
      return res.status(400).json({
        errCode: result.errCode || -1,
        message: result.message || "Không thể xác minh kết quả VNPay.",
      });
    }
    const clientUrl = String(process.env.CLIENT_URL || "http://localhost:5173")
      .split(",")[0]
      .trim()
      .replace(/\/+$/, "");
    const redirectUrl = new URL(
      `${clientUrl}/booking-success/${result.data.bookingId}`,
    );
    if (result.data.token) redirectUrl.searchParams.set("token", result.data.token);
    redirectUrl.searchParams.set("payment", result.data.paymentStatus);
    return res.redirect(302, redirectUrl.toString());
  } catch (error) {
    console.error("VNPay return processing error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể xác minh kết quả thanh toán VNPay.",
    });
  }
};

const handleMomoIpn = async (req, res) => {
  try {
    const result = await paymentService.handleMomoCallback(req.body);
    return res
      .status(200)
      .json(paymentService.createMomoIpnAcknowledgement(req.body, result));
  } catch (error) {
    console.error("MoMo IPN processing error:", error);
    return res.status(500).json({
      resultCode: 99,
      message: "Không thể xử lý callback thanh toán MoMo.",
    });
  }
};

const handleVietQrWebhook = async (req, res) => {
  try {
    const result = await paymentService.handleVietQrWebhook(
      req.body,
      req.get("x-vietqr-signature"),
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("VietQR webhook processing error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Không thể xử lý webhook thanh toán VietQR.",
    });
  }
};

module.exports = {
  handleVnpayIpn,
  handleVnpayReturn,
  handleMomoIpn,
  handleVietQrWebhook,
};

const nodemailer = require("nodemailer");

const createTransporter = () => {
  if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });
};

const escapeHtml = (value) =>
  String(value || "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );

const sendBookingStatusEmail = async ({
  status,
  toEmail,
  patientName,
  doctorName,
  specialtyName,
  clinicName,
  clinicAddress,
  date,
  timeLabel,
  cancelReason,
  refundPending,
  paymentStatus,
  paymentAmount,
  paymentProvider,
}) => {
  const transporter = createTransporter();
  const confirmed = status === "CONFIRMED";
  const subject = confirmed
    ? `[BookingCare] Lịch khám đã được xác nhận`
    : `[BookingCare] Thông báo hủy lịch khám`;
  const title = confirmed
    ? "Lịch khám đã được xác nhận"
    : "Lịch khám đã bị hủy";
  const intro = confirmed
    ? "Bác sĩ đã xác nhận lịch khám của bạn."
    : "Bác sĩ đã hủy lịch khám của bạn.";
  const details = [
    `Bệnh nhân: ${patientName}`,
    `Bác sĩ: ${doctorName}`,
    `Chuyên khoa: ${specialtyName || "Đang cập nhật"}`,
    `Phòng khám: ${clinicName || "Đang cập nhật"}`,
    `Địa chỉ: ${clinicAddress || "Đang cập nhật"}`,
    `Ngày khám: ${date}`,
    `Khung giờ: ${timeLabel}`,
  ];
  if (!confirmed && cancelReason) {
    details.push(`Lý do hủy: ${cancelReason}`);
  }
  const providerLabels = {
    VNPAY: "VNPay",
    MOMO: "MoMo",
    VIETQR: "VietQR",
  };
  const refundMessage = refundPending
    ? `Khoản thanh toán${paymentProvider && paymentProvider !== "NONE" ? ` qua ${providerLabels[paymentProvider] || paymentProvider}` : ""}${Number(paymentAmount) > 0 ? ` ${Number(paymentAmount).toLocaleString("vi-VN")} đ` : ""} đang chờ xử lý hoàn tiền.`
    : paymentStatus === "REFUNDED"
      ? "Khoản thanh toán đã được hoàn tiền."
      : "";
  if (!confirmed && refundMessage) details.push(refundMessage);
  const safe = {
    patientName: escapeHtml(patientName || "bạn"),
    title: escapeHtml(title),
    intro: escapeHtml(intro),
    doctorName: escapeHtml(doctorName),
    specialtyName: escapeHtml(specialtyName || "Đang cập nhật"),
    clinicName: escapeHtml(clinicName || "Đang cập nhật"),
    clinicAddress: escapeHtml(clinicAddress || "Đang cập nhật"),
    date: escapeHtml(date),
    timeLabel: escapeHtml(timeLabel),
    cancelReason: escapeHtml(cancelReason),
    refundMessage: escapeHtml(refundMessage),
  };
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
      <h3>Xin chào ${safe.patientName},</h3>
      <h2>${safe.title}</h2>
      <p>${safe.intro}</p>
      <ul>
        <li><strong>Bác sĩ:</strong> ${safe.doctorName}</li>
        <li><strong>Chuyên khoa:</strong> ${safe.specialtyName}</li>
        <li><strong>Phòng khám:</strong> ${safe.clinicName}</li>
        <li><strong>Địa chỉ:</strong> ${safe.clinicAddress}</li>
        <li><strong>Ngày khám:</strong> ${safe.date}</li>
        <li><strong>Khung giờ:</strong> ${safe.timeLabel}</li>
      </ul>
      ${
        !confirmed && cancelReason
          ? `<p><strong>Lý do hủy:</strong> ${safe.cancelReason}</p>`
          : ""
      }
      ${
        confirmed
          ? "<p><strong>Lưu ý:</strong> Vui lòng đến trước giờ hẹn 10–15 phút và mang theo giấy tờ cần thiết.</p>"
          : refundMessage
            ? `<p>${safe.refundMessage}</p>`
            : ""
      }
    </div>
  `;

  if (!transporter) {
    console.log("[DEV MAIL - BOOKING STATUS]", {
      to: toEmail,
      subject,
      status,
    });
    return;
  }

  await transporter.sendMail({
    from: `"BookingCare" <${process.env.MAIL_USER}>`,
    to: toEmail,
    subject,
    html,
    text: `${intro}\n\n${details.join("\n")}${
      !confirmed && cancelReason ? `\nLý do hủy: ${cancelReason}` : ""
    }${
      confirmed
        ? "\nLưu ý: Vui lòng đến trước giờ hẹn 10–15 phút và mang theo giấy tờ cần thiết."
        : refundMessage
          ? `\n${refundMessage}`
          : ""
    }`,
  });
};

const sendReminderEmail = async ({
  toEmail,
  patientName,
  doctorName,
  clinicName,
  clinicAddress,
  date,
  timeLabel,
}) => {
  const transporter = createTransporter();

  const subject = `[BookingCare] Nhắc lịch khám sắp tới: ${date} (${timeLabel})`;
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
      <h3>Xin chào ${patientName || "bạn"},</h3>
      <p>Hệ thống nhắc bạn có lịch khám sắp tới:</p>
      <ul>
        <li><strong>Bác sĩ:</strong> ${doctorName}</li>
        <li><strong>Thời gian:</strong> ${timeLabel} - ${date}</li>
        <li><strong>Cơ sở khám:</strong> ${clinicName || "Phòng khám chuyên khoa"}</li>
        <li><strong>Địa chỉ:</strong> ${clinicAddress || "Đang cập nhật"}</li>
      </ul>
      <p>Vui lòng đến sớm khoảng 10–15 phút để làm thủ tục thuận tiện.</p>
    </div>
  `;

  if (!transporter) {
    console.log("[DEV MAIL - REMINDER]", {
      to: toEmail,
      subject,
      date,
      timeLabel,
    });
    return;
  }

  await transporter.sendMail({
    from: `"BookingCare" <${process.env.MAIL_USER}>`,
    to: toEmail,
    subject,
    html,
  });
};

const sendRegistrationOtpEmail = async ({ toEmail, otp }) => {
  const transporter = createTransporter();
  if (!transporter) {
    const error = new Error(
      "Gmail is not configured for registration OTP delivery.",
    );
    error.code = "MAIL_NOT_CONFIGURED";
    throw error;
  }

  try {
    await transporter.sendMail({
      from: `"BookingCare" <${process.env.MAIL_USER}>`,
      to: toEmail,
      subject: "[BookingCare] Mã xác thực đăng ký",
      text: `Mã xác thực BookingCare của bạn là ${otp}. Mã có hiệu lực trong 5 phút. Không chia sẻ mã này với bất kỳ ai.`,
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#222">
          <h2>Xác thực email đăng ký BookingCare</h2>
          <p>Mã OTP của bạn:</p>
          <p style="font-size:30px;font-weight:bold;letter-spacing:8px;color:#0891b2">${otp}</p>
          <p>Mã có hiệu lực trong <strong>5 phút</strong>. Vì lý do bảo mật, không chia sẻ mã này với bất kỳ ai.</p>
          <p>Nếu bạn không yêu cầu đăng ký, hãy bỏ qua email này.</p>
        </div>
      `,
    });
  } catch (cause) {
    const error = new Error("Gmail failed to deliver the registration OTP.");
    error.code = "MAIL_DELIVERY_FAILED";
    error.cause = cause;
    throw error;
  }
};

module.exports = {
  sendBookingStatusEmail,
  sendReminderEmail,
  sendRegistrationOtpEmail,
};

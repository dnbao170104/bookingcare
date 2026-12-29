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

const sendConfirmationEmail = async ({
  toEmail,
  patientName,
  doctorName,
  date,
  timeLabel,
  confirmUrl,
}) => {
  const transporter = createTransporter();

  const subject = `[BookingCare] Xác nhận lịch khám với ${doctorName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
      <h3>Xin chào ${patientName || "bạn"},</h3>
      <p>Bạn vừa đăng ký giữ chỗ lịch khám với thông tin sau:</p>
      <ul>
        <li><strong>Bác sĩ:</strong> ${doctorName}</li>
        <li><strong>Ngày khám:</strong> ${date}</li>
        <li><strong>Khung giờ:</strong> ${timeLabel}</li>
      </ul>
      <p><strong>Lưu ý:</strong> Vui lòng bấm vào nút dưới đây trong vòng <strong>1 phút</strong> để xác nhận lịch hẹn. Nếu quá 1 phút chưa xác nhận, khung giờ sẽ tự động được giải phóng.</p>
      <p style="margin: 20px 0;">
        <a href="${confirmUrl}" style="background:#f59e0b;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold;display:inline-block;">
          Xác nhận đặt lịch khám
        </a>
      </p>
      <p style="font-size:12px;color:#666;">Nếu nút không bấm được, hãy copy link này: ${confirmUrl}</p>
    </div>
  `;

  if (!transporter) {
    console.log("[DEV MAIL - CONFIRMATION]", {
      to: toEmail,
      subject,
      confirmUrl,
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
    throw new Error("Gmail is not configured for registration OTP delivery.");
  }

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
};

module.exports = {
  sendConfirmationEmail,
  sendReminderEmail,
  sendRegistrationOtpEmail,
};

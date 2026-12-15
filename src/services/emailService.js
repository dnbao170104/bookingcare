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

module.exports = {
  sendConfirmationEmail,
  sendReminderEmail,
};

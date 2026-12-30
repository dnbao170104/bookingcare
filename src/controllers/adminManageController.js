const adminManageService = require("../services/adminManageService");

const handleGetAllUsers = async (req, res) => {
  try {
    const result = await adminManageService.getAllUsers();
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleUpsertUserAndDoctorInfor = async (req, res) => {
  try {
    const result = await adminManageService.upsertUserAndDoctorInfor(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleDeleteUserById = async (req, res) => {
  try {
    const result = await adminManageService.deleteUserById(
      req.params.id,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleCreateDoctorAccount = async (req, res) => {
  try {
    const result = await adminManageService.createDoctorAccount(req.body);
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleToggleUserActiveStatus = async (req, res) => {
  try {
    const result = await adminManageService.toggleUserActiveStatus({
      userId: req.params.id,
      isActive: req.body?.isActive,
    });
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleCreateSpecialty = async (req, res) => {
  try {
    const result = await adminManageService.createSpecialty(
      req.body,
      req.query.lang,
    );
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleUpsertSpecialty = async (req, res) => {
  try {
    const result = await adminManageService.upsertSpecialty(
      req.body,
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Save specialty error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể lưu chuyên khoa" });
  }
};

const handleDeleteSpecialty = async (req, res) => {
  try {
    const result = await adminManageService.deleteSpecialty(
      req.params.id,
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Delete specialty error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể xóa chuyên khoa" });
  }
};

const handleUpsertClinic = async (req, res) => {
  try {
    const result = await adminManageService.upsertClinic(
      req.body,
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Save clinic error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể lưu cơ sở y tế" });
  }
};

const handleDeleteClinic = async (req, res) => {
  try {
    const result = await adminManageService.deleteClinic(
      req.params.id,
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (error) {
    console.error("Delete clinic error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể xóa cơ sở y tế" });
  }
};

const handleGetDashboardMetrics = async (req, res) => {
  try {
    const result = await adminManageService.getDashboardMetrics();
    return res.status(200).json(result);
  } catch (error) {
    console.error("Get admin dashboard metrics error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể tải thống kê" });
  }
};

const handleGetAdminSchedules = async (req, res) => {
  try {
    const result = await adminManageService.getAdminSchedules(req.query);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Get admin schedules error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể tải lịch làm việc" });
  }
};

const handleGetAdminInvoices = async (req, res) => {
  try {
    const result = await adminManageService.getAdminInvoices(req.query);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Get admin invoices error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể tải hóa đơn" });
  }
};

const handleUpdateInvoicePaymentStatus = async (req, res) => {
  try {
    const result = await adminManageService.updateInvoicePaymentStatus(
      req.params.id,
      req.body,
      req.query.lang,
    );
    return res.status(result.errCode === 0 ? 200 : result.errCode === 2 ? 404 : 400).json(result);
  } catch (error) {
    console.error("Update invoice payment status error:", error);
    return res.status(500).json({ errCode: -1, message: "Không thể cập nhật thanh toán" });
  }
};

const handleGetAllBookingsForAdmin = async (req, res) => {
  try {
    const result = await adminManageService.getAllBookingsForAdmin(req.query);
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

const handleGetAdminBookingSummary = async (req, res) => {
  try {
    const result = await adminManageService.getAdminBookingSummary(req.query);
    return res.status(result.errCode === 0 ? 200 : 400).json(result);
  } catch (e) {
    console.error("Get admin booking summary error:", e);
    return res.status(500).json({ errCode: -1, message: "Không thể tải thống kê lịch hẹn." });
  }
};

module.exports = {
  handleGetAllUsers,
  handleUpsertUserAndDoctorInfor,
  handleDeleteUserById,
  handleCreateDoctorAccount,
  handleToggleUserActiveStatus,
  handleCreateSpecialty,
  handleUpsertSpecialty,
  handleDeleteSpecialty,
  handleUpsertClinic,
  handleDeleteClinic,
  handleGetDashboardMetrics,
  handleGetAdminSchedules,
  handleGetAdminInvoices,
  handleUpdateInvoicePaymentStatus,
  handleGetAllBookingsForAdmin,
  handleGetAdminBookingSummary,
};

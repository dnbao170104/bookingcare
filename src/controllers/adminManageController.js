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

const handleGetAllBookingsForAdmin = async (req, res) => {
  try {
    const result = await adminManageService.getAllBookingsForAdmin(req.query);
    return res.status(200).json(result);
  } catch (e) {
    return res.status(500).json({ errCode: -1, message: e.message });
  }
};

module.exports = {
  handleGetAllUsers,
  handleUpsertUserAndDoctorInfor,
  handleDeleteUserById,
  handleCreateDoctorAccount,
  handleToggleUserActiveStatus,
  handleCreateSpecialty,
  handleGetAllBookingsForAdmin,
};

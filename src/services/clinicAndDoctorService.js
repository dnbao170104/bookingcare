const { Op } = require("sequelize");
const db = require("../models");

/**
 * Lấy danh sách cơ sở y tế (tổng hợp theo clinicId / nameClinic + addressClinic từ Doctor_Infor)
 * Hỗ trợ query: ?keyword=...
 */
const getClinics = async (query = {}, lang = "vi") => {
  if (!db.Doctor_Infor) {
    return {
      errCode: 0,
      message: lang === "en" ? "OK" : "Lấy danh sách cơ sở y tế thành công",
      data: [],
    };
  }

  const keyword = String(query.keyword || "")
    .trim()
    .toLowerCase();

  const rows = await db.Doctor_Infor.findAll({
    attributes: [
      "id",
      "doctorId",
      "specialtyId",
      "clinicId",
      "nameClinic",
      "addressClinic",
      "consultationFee",
      "depositRate",
    ],
    include: [
      ...(db.User
        ? [
            {
              model: db.User,
              as: "Doctor_InforData",
              required: false,
              attributes: ["id", "firstName", "lastName", "roleId", "isActive"],
            },
          ]
        : []),
      ...(db.Specialty
        ? [
            {
              model: db.Specialty,
              as: "specialtyData",
              required: false,
              attributes: ["id", "name"],
            },
          ]
        : []),
    ],
    order: [["id", "ASC"]],
  });

  const clinicMap = new Map();

  for (const raw of rows) {
    const item = raw.get({ plain: true });
    const nameClinic = String(item.nameClinic || "").trim();
    const addressClinic = String(item.addressClinic || "").trim();

    if (!nameClinic && !addressClinic && !item.clinicId) continue;

    // Bỏ qua bác sĩ bị vô hiệu hóa nếu có thông tin User
    const userInfo = item.Doctor_InforData;
    if (userInfo && (userInfo.isActive === false || userInfo.isActive === 0)) {
      continue;
    }

    const key = item.clinicId
      ? `clinic_${item.clinicId}`
      : `${nameClinic.toLowerCase()}__${addressClinic.toLowerCase()}`;

    if (!clinicMap.has(key)) {
      clinicMap.set(key, {
        key,
        clinicId: item.clinicId ?? null,
        nameClinic,
        addressClinic,
        doctorCount: 0,
        specialtyIds: new Set(),
        specialties: [],
        minConsultationFee: null,
      });
    }

    const entry = clinicMap.get(key);
    if (!entry.nameClinic && nameClinic) entry.nameClinic = nameClinic;
    if (!entry.addressClinic && addressClinic)
      entry.addressClinic = addressClinic;
    entry.doctorCount += 1;

    if (item.specialtyId) {
      entry.specialtyIds.add(Number(item.specialtyId));
    }

    const specialtyName = item.specialtyData?.name;
    if (specialtyName && !entry.specialties.includes(specialtyName)) {
      entry.specialties.push(specialtyName);
    }

    const fee = Number(item.consultationFee);
    if (!Number.isNaN(fee) && fee > 0) {
      entry.minConsultationFee =
        entry.minConsultationFee === null
          ? fee
          : Math.min(entry.minConsultationFee, fee);
    }
  }

  let clinics = Array.from(clinicMap.values()).map((c) => ({
    key: c.key,
    clinicId: c.clinicId,
    nameClinic: c.nameClinic,
    addressClinic: c.addressClinic,
    doctorCount: c.doctorCount,
    specialtyIds: Array.from(c.specialtyIds),
    specialties: c.specialties,
    minConsultationFee: c.minConsultationFee,
  }));

  if (keyword) {
    clinics = clinics.filter(
      (c) =>
        c.nameClinic.toLowerCase().includes(keyword) ||
        c.addressClinic.toLowerCase().includes(keyword) ||
        c.specialties.some((s) => s.toLowerCase().includes(keyword)),
    );
  }

  return {
    errCode: 0,
    message: lang === "en" ? "OK" : "Lấy danh sách cơ sở y tế thành công",
    data: clinics,
  };
};

/**
 * Lấy danh sách bác sĩ (roleId = 'R2', mặc định chỉ lấy tài khoản đang hoạt động)
 * Hỗ trợ query: ?specialtyId=...&clinicId=...&clinicName=...&keyword=...&includeInactive=true
 */
const getDoctors = async (query = {}, lang = "vi") => {
  const whereUser = {
    roleId: "R2",
  };

  if (query.includeInactive !== "true") {
    whereUser[Op.or] = [
      { isActive: true },
      { isActive: 1 },
      { isActive: null },
    ];
  }

  const keyword = String(query.keyword || "").trim();
  if (keyword) {
    whereUser[Op.and] = [
      {
        [Op.or]: [
          { firstName: { [Op.like]: `%${keyword}%` } },
          { lastName: { [Op.like]: `%${keyword}%` } },
          { email: { [Op.like]: `%${keyword}%` } },
        ],
      },
    ];
  }

  const doctorInforWhere = {};
  if (query.specialtyId && query.specialtyId !== "ALL") {
    doctorInforWhere.specialtyId = Number(query.specialtyId);
  }
  if (query.clinicId && query.clinicId !== "ALL") {
    doctorInforWhere.clinicId = Number(query.clinicId);
  }
  if (query.clinicName && query.clinicName !== "ALL") {
    doctorInforWhere.nameClinic = {
      [Op.like]: `%${String(query.clinicName).trim()}%`,
    };
  }

  const hasDoctorInforFilter = Object.keys(doctorInforWhere).length > 0;

  const doctors = await db.User.findAll({
    where: whereUser,
    attributes: { exclude: ["password"] },
    include: db.Doctor_Infor
      ? [
          {
            model: db.Doctor_Infor,
            as: "Doctor_Infor", // giữ nguyên nếu User.associate dùng alias này; nếu dùng Doctor_InforData thì đổi lại cho khớp
            required: hasDoctorInforFilter,
            ...(hasDoctorInforFilter ? { where: doctorInforWhere } : {}),
            ...(db.Specialty
              ? {
                  include: [
                    {
                      model: db.Specialty,
                      as: "specialtyData",
                      required: false,
                      attributes: ["id", "name"],
                    },
                  ],
                }
              : {}),
          },
        ]
      : [],
    order: [["id", "DESC"]],
  });

  return {
    errCode: 0,
    message: lang === "en" ? "OK" : "Lấy danh sách bác sĩ thành công",
    data: doctors.map((d) => d.get({ plain: true })),
  };
};

module.exports = {
  getClinics,
  getDoctors,
};

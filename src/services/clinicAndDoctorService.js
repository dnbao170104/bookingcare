const { Op } = require("sequelize");
const db = require("../models");

/**
 * Lấy danh sách cơ sở y tế (tổng hợp theo clinicId / nameClinic + addressClinic từ Doctor_Infor)
 * Hỗ trợ query: ?keyword=...
 */
const getClinics = async (query = {}, lang = "vi") => {
  const keyword = String(query.keyword || "")
    .trim()
    .toLowerCase();

  const [clinicRows, doctorRows] = await Promise.all([
    db.Clinic.findAll({ order: [["id", "ASC"]] }),
    db.Doctor_Infor
      ? db.Doctor_Infor.findAll({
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
      ...(db.Clinic
        ? [
            {
              model: db.Clinic,
              as: "clinicData",
              required: false,
            },
          ]
        : []),
    ],
    order: [["id", "ASC"]],
      })
      : [],
  ]);

  const clinicMap = new Map();
  for (const raw of clinicRows) {
    const clinic = raw.get({ plain: true });
    const key = `clinic_${clinic.id}`;
    clinicMap.set(key, {
      key,
      clinicId: clinic.id,
      nameClinic: clinic.name || "",
      addressClinic: clinic.address || "",
      image: clinic.image || "",
      description: clinic.description || "",
      doctorCount: 0,
      specialtyIds: new Set(),
      specialties: [],
      minConsultationFee: null,
    });
  }

  for (const raw of doctorRows) {
    const item = raw.get({ plain: true });
    const registeredClinic = item.clinicData || {};
    const nameClinic = String(
      registeredClinic.name || item.nameClinic || "",
    ).trim();
    const addressClinic = String(
      registeredClinic.address || item.addressClinic || "",
    ).trim();

    if (!nameClinic && !addressClinic && !item.clinicId) continue;

    // Bỏ qua bác sĩ bị vô hiệu hóa nếu có thông tin User
    const userInfo = item.Doctor_InforData;
    if (userInfo && (userInfo.isActive === false || userInfo.isActive === 0)) {
      continue;
    }

    const legacyMatch = !item.clinicId
      ? Array.from(clinicMap.entries()).find(([, clinic]) => {
          return (
            clinic.nameClinic.toLowerCase() === nameClinic.toLowerCase() &&
            clinic.addressClinic.toLowerCase() === addressClinic.toLowerCase()
          );
        })
      : null;
    const key = item.clinicId
      ? `clinic_${item.clinicId}`
      : legacyMatch?.[0] ||
        `${nameClinic.toLowerCase()}__${addressClinic.toLowerCase()}`;

    if (!clinicMap.has(key)) {
      clinicMap.set(key, {
        key,
        clinicId: item.clinicId ?? null,
        nameClinic,
        addressClinic,
        image: registeredClinic.image || "",
        description: registeredClinic.description || "",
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
    image: c.image,
    description: c.description,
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
  const doctorInforIncludes = [];
  if (db.Specialty) {
    doctorInforIncludes.push({
      model: db.Specialty,
      as: "specialtyData",
      required: false,
      attributes: ["id", "name"],
    });
  }
  if (db.Clinic) {
    doctorInforIncludes.push({
      model: db.Clinic,
      as: "clinicData",
      required: false,
    });
  }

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
            include: doctorInforIncludes,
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

const getTopDoctors = async (limit = 8, days = 7, lang = "vi") => {
  const parsedLimit = Number.parseInt(limit, 10);
  const parsedDays = Number.parseInt(days, 10);
  const safeLimit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), 50)
    : 8;
  const safeDays = Number.isFinite(parsedDays)
    ? Math.min(Math.max(parsedDays, 1), 3650)
    : 7;
  const cutoff = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

  const userRows = await db.User.findAll({
    where: { roleId: "R2", isActive: true },
    attributes: ["id", "firstName", "lastName", "image"],
    include: [
      {
        model: db.Doctor_Infor,
        as: "Doctor_Infor",
        required: false,
        attributes: [
          "nameClinic",
          "addressClinic",
          "count",
          "consultationFee",
          "clinicId",
        ],
        include: [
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
          ...(db.Clinic
            ? [
                {
                  model: db.Clinic,
                  as: "clinicData",
                  required: false,
                  attributes: ["id", "name", "address"],
                },
              ]
            : []),
        ],
      },
    ],
  });

  const recentBookings = await db.Booking.findAll({
    where: { createdAt: { [Op.gte]: cutoff } },
    attributes: ["doctorId", "statusId"],
    raw: true,
  });
  const hasRecentBookings = recentBookings.length > 0;
  const bookings = hasRecentBookings
    ? recentBookings
    : await db.Booking.findAll({
        attributes: ["doctorId", "statusId"],
        raw: true,
      });

  const bookingStats = new Map();
  for (const booking of bookings) {
    const doctorId = Number(booking.doctorId);
    if (!Number.isFinite(doctorId)) continue;
    const stats = bookingStats.get(doctorId) || {
      completedCount: 0,
      confirmedCount: 0,
      bookingCount: 0,
      cancelledCount: 0,
    };
    if (booking.statusId === "S3") {
      stats.completedCount += 1;
      stats.bookingCount += 1;
    } else if (booking.statusId === "S2") {
      stats.confirmedCount += 1;
      stats.bookingCount += 1;
    } else if (booking.statusId === "S1") {
      stats.bookingCount += 1;
    } else if (booking.statusId === "S4") {
      stats.cancelledCount += 1;
    }
    bookingStats.set(doctorId, stats);
  }

  const doctors = userRows.map((row) => {
    const user = row.get({ plain: true });
    const info = user.Doctor_Infor || {};
    const stats = bookingStats.get(Number(user.id)) || {
      completedCount: 0,
      confirmedCount: 0,
      bookingCount: 0,
      cancelledCount: 0,
    };
    const infoCount = Number(info.count) || 0;
    const featuredScore =
      stats.completedCount * 5 +
      stats.confirmedCount * 2 +
      stats.bookingCount +
      infoCount * 0.5 -
      stats.cancelledCount;
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      image: user.image || "",
      specialtyName: info.specialtyData?.name || "",
      clinicName: info.clinicData?.name || info.nameClinic || "",
      addressClinic: info.clinicData?.address || info.addressClinic || "",
      consultationFee: Number(info.consultationFee) || 0,
      featuredScore,
      completedCount: stats.completedCount,
      bookingCount: stats.bookingCount,
      doctorInfoCount: infoCount,
    };
  });

  doctors.sort(
    (a, b) =>
      b.featuredScore - a.featuredScore ||
      b.completedCount - a.completedCount ||
      b.doctorInfoCount - a.doctorInfoCount ||
      Number(b.id) - Number(a.id),
  );

  return {
    errCode: 0,
    message:
      lang === "en" ? "Featured doctors loaded" : "Lấy danh sách bác sĩ nổi bật thành công",
    data: doctors.slice(0, safeLimit).map(({ doctorInfoCount, ...doctor }) => doctor),
    usedHistoricalFallback: !hasRecentBookings,
    days: safeDays,
  };
};

const searchCatalog = async (query = {}, lang = "vi") => {
  const keyword = String(query.keyword || "").trim();
  if (keyword.length < 2) {
    return {
      errCode: 0,
      data: { doctors: [], clinics: [], specialties: [] },
    };
  }

  const [doctorResult, clinicResult, specialtyRows] = await Promise.all([
    getDoctors({ keyword }, lang),
    getClinics({ keyword }, lang),
    db.Specialty.findAll({
      where: { name: { [Op.like]: `%${keyword}%` } },
      attributes: ["id", "name", "description", "image"],
      order: [["name", "ASC"]],
      limit: 6,
      raw: true,
    }),
  ]);
  return {
    errCode: 0,
    data: {
      doctors: doctorResult.data.slice(0, 6).map((doctor) => {
        const info = doctor.Doctor_Infor || {};
        return {
          id: doctor.id,
          name: [doctor.lastName, doctor.firstName].filter(Boolean).join(" "),
          specialty: info.specialtyData?.name || "",
          clinic:
            info.clinicData?.name || info.nameClinic || "",
          clinicId: info.clinicId || null,
        };
      }),
      clinics: clinicResult.data.slice(0, 6),
      specialties: specialtyRows,
    },
  };
};

module.exports = {
  getClinics,
  getDoctors,
  getTopDoctors,
  searchCatalog,
};

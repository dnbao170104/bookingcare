const db = require("../models");

const normalizeLang = (lang) => (lang === "en" ? "en" : "vi");

const encodeImageBuffer = (image) => {
  if (!image) return "";
  if (Buffer.isBuffer(image)) {
    return image.toString("base64");
  }
  return image;
};

const getAllSpecialties = async (options = {}, lang = "vi") => {
  const safeLang = normalizeLang(lang);
  const limit = Number(options.limit);

  const queryOptions = {
    order: [["id", "ASC"]],
    raw: true,
  };

  if (Number.isInteger(limit) && limit > 0) {
    queryOptions.limit = limit;
  }

  const rows = await db.Specialty.findAll(queryOptions);

  const items = rows.map((item) => ({
    ...item,
    image: encodeImageBuffer(item.image),
  }));

  return {
    errCode: 0,
    message:
      safeLang === "en"
        ? "Fetched specialties successfully"
        : "Lấy danh sách chuyên khoa thành công",
    lang: safeLang,
    data: items,
  };
};

const getAllClinics = async (options = {}, lang = "vi") => {
  const safeLang = normalizeLang(lang);
  const limit = Number(options.limit);

  const queryOptions = {
    order: [["id", "ASC"]],
    raw: true,
  };

  if (Number.isInteger(limit) && limit > 0) {
    queryOptions.limit = limit;
  }

  const rows = await db.Clinic.findAll(queryOptions);

  const items = rows.map((item) => ({
    ...item,
    image: encodeImageBuffer(item.image),
  }));

  return {
    errCode: 0,
    message:
      safeLang === "en"
        ? "Fetched clinics successfully"
        : "Lấy danh sách phòng khám thành công",
    lang: safeLang,
    data: items,
  };
};
const getDetailSpecialtyById = async (id, location = "ALL", lang = "vi") => {
  const safeLang = normalizeLang(lang);

  if (!id) {
    return {
      errCode: 1,
      message:
        safeLang === "en"
          ? "Missing required parameter: id"
          : "Thiếu tham số bắt buộc: id",
    };
  }

  const specialty = await db.Specialty.findOne({
    where: { id },
    include: [
      {
        model: db.Doctor_Infor,
        as: "specialtyData",
        required: false,
        include: [
          {
            model: db.User,
            as: "Doctor_InforData",
            attributes: { exclude: ["password"] },
          },
        ],
      },
    ],
  });

  if (!specialty) {
    return {
      errCode: 2,
      message:
        safeLang === "en"
          ? "Specialty not found"
          : "Không tìm thấy chuyên khoa",
    };
  }

  const plain = specialty.get({ plain: true });
  const rawDoctors = Array.isArray(plain.specialtyData)
    ? plain.specialtyData
    : [];

  // Lọc theo location nếu truyền khác "ALL" và có dữ liệu location/provinceId
  const filteredDoctors =
    location && location !== "ALL"
      ? rawDoctors.filter((item) => {
          const doc = item.Doctor_InforData || {};
          return (
            String(item.provinceId || doc.provinceId || "") === String(location)
          );
        })
      : rawDoctors;

  const doctorSpecialty = filteredDoctors.map((item) => {
    const doc = item.Doctor_InforData || {};
    return {
      ...item,
      id: item.id,
      doctorId: item.doctorId || doc.id,
      User: {
        ...doc,
        image: encodeImageBuffer(doc.image),
      },
    };
  });

  return {
    errCode: 0,
    message:
      safeLang === "en"
        ? "Fetched specialty detail successfully"
        : "Lấy chi tiết chuyên khoa thành công",
    lang: safeLang,
    data: {
      ...plain,
      image: encodeImageBuffer(plain.image),
      doctorSpecialty,
    },
  };
};
module.exports = {
  getAllSpecialties,
  getAllClinics,
  getDetailSpecialtyById,
};

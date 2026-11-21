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

module.exports = {
  getAllSpecialties,
  getAllClinics,
};

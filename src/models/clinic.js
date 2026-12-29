"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Clinic extends Model {
    static associate(models) {
      // Một phòng khám có thể chứa thông tin cấu hình của nhiều bác sĩ
      Clinic.hasMany(models.Doctor_Infor, {
        foreignKey: "clinicId",
        as: "clinicData",
      });
      // Hoặc liên kết với bảng Markdown nếu dùng chung cấu trúc quản lý bài viết
    }
  }

  Clinic.init(
    {
      name: DataTypes.STRING,
      address: DataTypes.STRING,
      image: DataTypes.TEXT("medium"),
      description: DataTypes.TEXT("long"),
    },
    {
      sequelize,
      modelName: "Clinic",
      tableName: "Clinics",
    },
  );

  return Clinic;
};

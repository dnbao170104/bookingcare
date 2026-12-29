"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Doctor_Infor extends Model {
    static associate(models) {
      if (models.User) {
        Doctor_Infor.belongsTo(models.User, {
          foreignKey: "doctorId",
          targetKey: "id",
          as: "Doctor_InforData",
        });
      }

      if (models.Specialty) {
        Doctor_Infor.belongsTo(models.Specialty, {
          foreignKey: "specialtyId",
          targetKey: "id",
          as: "specialtyData",
        });
      }
      if (models.Clinic) {
        Doctor_Infor.belongsTo(models.Clinic, {
          foreignKey: "clinicId",
          as: "clinicData",
        });
      }
    }
  }

  Doctor_Infor.init(
    {
      doctorId: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      specialtyId: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      clinicId: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      addressClinic: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      nameClinic: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      note: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      count: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      consultationFee: {
        type: DataTypes.DECIMAL(12, 2),
        defaultValue: 0,
      },
      depositRate: {
        type: DataTypes.DECIMAL(5, 2),
        defaultValue: 30.0,
      },
    },
    {
      sequelize,
      modelName: "Doctor_Infor",
      tableName: "doctor_infors",
      freezeTableName: true,
    },
  );

  return Doctor_Infor;
};

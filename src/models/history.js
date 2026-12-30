"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class History extends Model {
    static associate(models) {
      History.belongsTo(models.User, {
        foreignKey: "patientId",
        targetKey: "id",
        as: "patientHistoryData",
      });
      History.belongsTo(models.User, {
        foreignKey: "doctorId",
        targetKey: "id",
        as: "doctorHistoryData",
      });
      History.belongsTo(models.Booking, {
        foreignKey: "bookingId",
        as: "bookingHistoryData",
      });
    }
  }

  History.init(
    {
      bookingId: DataTypes.INTEGER,
      patientId: DataTypes.INTEGER,
      doctorId: DataTypes.INTEGER,
      description: DataTypes.TEXT,
      diagnosis: DataTypes.TEXT,
      symptoms: DataTypes.TEXT,
      instructions: DataTypes.TEXT,
      followUpDate: DataTypes.DATEONLY,
      files: DataTypes.TEXT,
    },
    {
      sequelize,
      modelName: "History",
      tableName: "Histories",
    },
  );

  return History;
};

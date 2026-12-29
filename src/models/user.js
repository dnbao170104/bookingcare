"use strict";
const { Model } = require("sequelize");
module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      if (models.Doctor_Infor) {
        User.hasOne(models.Doctor_Infor, {
          foreignKey: "doctorId",
          sourceKey: "id",
          as: "Doctor_Infor",
        });
      }

      if (models.Allcode) {
        User.belongsTo(models.Allcode, {
          foreignKey: "roleId",
          targetKey: "key",
          as: "roleData",
        });
      }
    }
  }
  User.init(
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
        },
      },
      password: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      firstName: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      lastName: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      address: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      phoneNumber: {
        type: DataTypes.STRING(32),
        allowNull: true,
      },
      image: {
        type: DataTypes.TEXT("medium"),
        allowNull: true,
      },
      gender: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
      },
      roleId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },
    },
    {
      sequelize,
      modelName: "User",
    },
  );
  return User;
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query("SET NAMES utf8mb4;");

    const now = new Date();
    const roles = [
      {
        key: "R1",
        type: "ROLE",
        valueEn: "Admin",
        valueVi: "Quản trị viên",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "R2",
        type: "ROLE",
        valueEn: "Doctor",
        valueVi: "Bác sĩ",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "R3",
        type: "ROLE",
        valueEn: "Patient",
        valueVi: "Bệnh nhân",
        createdAt: now,
        updatedAt: now,
      },
    ];

    for (const role of roles) {
      const [existing] = await queryInterface.sequelize.query(
        "SELECT id FROM `Allcodes` WHERE `key` = :key AND `type` = :type LIMIT 1;",
        {
          replacements: {
            key: role.key,
            type: role.type,
          },
        },
      );

      if (!existing || existing.length === 0) {
        await queryInterface.bulkInsert("Allcodes", [role], {});
      }
    }
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("Allcodes", {
      key: ["R1", "R2", "R3"],
      type: "ROLE",
    });
  },
};

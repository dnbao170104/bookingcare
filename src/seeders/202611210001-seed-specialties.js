"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query("SET NAMES utf8mb4;");

    const now = new Date();
    const specialties = [
      {
        name: "Cơ Xương Khớp",
        description:
          "<p>Khám và điều trị các bệnh lý cơ, xương, khớp, cột sống, thoát vị đĩa đệm và phục hồi chức năng vận động.</p>",
        image: "",
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Thần Kinh",
        description:
          "<p>Tư vấn và điều trị đau đầu, mất ngủ, rối loạn tiền đình, tai biến mạch máu não và các bệnh lý hệ thần kinh.</p>",
        image: "",
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Tiêu Hóa",
        description:
          "<p>Khám và điều trị viêm loét dạ dày - tá tràng, trào ngược dạ dày thực quản, viêm đại tràng và bệnh lý gan mật.</p>",
        image: "",
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Tim Mạch",
        description:
          "<p>Tầm soát và điều trị tăng huyết áp, rối loạn nhịp tim, bệnh mạch vành và suy tim.</p>",
        image: "",
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Da Liễu",
        description:
          "<p>Điều trị mụn trứng cá, viêm da cơ địa, mề đay, nấm da và chăm sóc da chuyên sâu.</p>",
        image: "",
        createdAt: now,
        updatedAt: now,
      },
    ];

    // Tránh chèn trùng nếu chạy seeder nhiều lần
    for (const item of specialties) {
      const [existing] = await queryInterface.sequelize.query(
        "SELECT id FROM `Specialties` WHERE `name` = :name LIMIT 1;",
        {
          replacements: { name: item.name },
        },
      );

      if (!existing || existing.length === 0) {
        await queryInterface.bulkInsert("Specialties", [item], {});
      }
    }
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("Specialties", {
      name: ["Cơ Xương Khớp", "Thần Kinh", "Tiêu Hóa", "Tim Mạch", "Da Liễu"],
    });
  },
};

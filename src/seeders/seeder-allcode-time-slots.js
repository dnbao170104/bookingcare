"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    const timeSlots = [
      {
        key: "T1",
        type: "TIME",
        valueEn: "08:00 AM - 09:00 AM",
        valueVi: "08:00 - 09:00",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T2",
        type: "TIME",
        valueEn: "09:00 AM - 10:00 AM",
        valueVi: "09:00 - 10:00",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T3",
        type: "TIME",
        valueEn: "10:00 AM - 11:00 AM",
        valueVi: "10:00 - 11:00",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T4",
        type: "TIME",
        valueEn: "11:00 AM - 12:00 PM",
        valueVi: "11:00 - 12:00",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T5",
        type: "TIME",
        valueEn: "01:30 PM - 02:30 PM",
        valueVi: "13:30 - 14:30",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T6",
        type: "TIME",
        valueEn: "02:30 PM - 03:30 PM",
        valueVi: "14:30 - 15:30",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T7",
        type: "TIME",
        valueEn: "03:30 PM - 04:30 PM",
        valueVi: "15:30 - 16:30",
        createdAt: now,
        updatedAt: now,
      },
      {
        key: "T8",
        type: "TIME",
        valueEn: "04:30 PM - 05:30 PM",
        valueVi: "16:30 - 17:30",
        createdAt: now,
        updatedAt: now,
      },
    ];

    const existingRows = await queryInterface.sequelize.query(
      `SELECT \`key\` FROM \`allcodes\` WHERE \`type\` = 'TIME'`,
      { type: Sequelize.QueryTypes.SELECT },
    );

    const existingKeys = new Set(existingRows.map((row) => row.key));
    const slotsToInsert = timeSlots.filter(
      (slot) => !existingKeys.has(slot.key),
    );

    if (slotsToInsert.length > 0) {
      await queryInterface.bulkInsert("allcodes", slotsToInsert, {});
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete(
      "allcodes",
      {
        type: "TIME",
        key: ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"],
      },
      {},
    );
  },
};

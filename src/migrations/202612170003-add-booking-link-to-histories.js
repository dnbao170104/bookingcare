"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable("Histories");
    if (!columns.bookingId) {
      await queryInterface.addColumn("Histories", "bookingId", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }

    await queryInterface.addIndex("Histories", ["bookingId"], {
      name: "idx_histories_bookingId",
    });
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable("Histories");
    if (columns.bookingId) {
      await queryInterface.removeIndex("Histories", "idx_histories_bookingId");
      await queryInterface.removeColumn("Histories", "bookingId");
    }
  },
};

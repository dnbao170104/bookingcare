"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableName = "Bookings";
    const columns = await queryInterface.describeTable(tableName);
    if (!columns.cancelReason) {
      await queryInterface.addColumn(tableName, "cancelReason", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableName = "Bookings";
    const columns = await queryInterface.describeTable(tableName);
    if (columns.cancelReason) {
      await queryInterface.removeColumn(tableName, "cancelReason");
    }
  },
};

"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable("Schedules");
    if (!columns.isActive) {
      await queryInterface.addColumn("Schedules", "isActive", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }
    await queryInterface.sequelize.query(
      "UPDATE `Schedules` SET `isActive` = 1 WHERE `isActive` IS NULL",
    );
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable("Schedules");
    if (columns.isActive) {
      await queryInterface.removeColumn("Schedules", "isActive");
    }
  },
};

"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable("Users");
    if (!columns.phoneNumber) {
      await queryInterface.addColumn("Users", "phoneNumber", {
        type: Sequelize.STRING(32),
        allowNull: true,
      });
    }
    if (!columns.avatar && !columns.image) {
      await queryInterface.addColumn("Users", "image", {
        type: Sequelize.TEXT("medium"),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable("Users");
    if (columns.image && !columns.avatar) {
      await queryInterface.removeColumn("Users", "image");
    } else if (columns.avatar) {
      await queryInterface.removeColumn("Users", "avatar");
    }
    if (columns.phoneNumber) {
      await queryInterface.removeColumn("Users", "phoneNumber");
    }
  },
};

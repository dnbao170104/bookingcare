"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    let columns = await queryInterface.describeTable("Users");
    if (!columns.phoneNumber) {
      await queryInterface.addColumn("Users", "phoneNumber", {
        type: Sequelize.STRING(32),
        allowNull: true,
      });
      columns = await queryInterface.describeTable("Users");
    }

    if (columns.avatar && !columns.image) {
      await queryInterface.renameColumn("Users", "avatar", "image");
    } else if (!columns.image) {
      await queryInterface.addColumn("Users", "image", {
        type: Sequelize.TEXT("medium"),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable("Users");
    if (columns.image && !columns.avatar) {
      await queryInterface.renameColumn("Users", "image", "avatar");
    }
  },
};

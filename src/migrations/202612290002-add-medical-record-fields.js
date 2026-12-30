"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = await queryInterface.describeTable("Histories");
    const fields = {
      diagnosis: Sequelize.TEXT,
      symptoms: Sequelize.TEXT,
      instructions: Sequelize.TEXT,
      followUpDate: Sequelize.DATEONLY,
    };

    for (const [name, type] of Object.entries(fields)) {
      if (!columns[name]) {
        await queryInterface.addColumn("Histories", name, {
          type,
          allowNull: true,
        });
      }
    }

    await queryInterface.sequelize.query(
      "UPDATE `Histories` SET `diagnosis` = `description` WHERE (`diagnosis` IS NULL OR `diagnosis` = '') AND `description` IS NOT NULL",
    );
  },

  async down(queryInterface) {
    const columns = await queryInterface.describeTable("Histories");
    for (const name of ["followUpDate", "instructions", "symptoms", "diagnosis"]) {
      if (columns[name]) {
        await queryInterface.removeColumn("Histories", name);
      }
    }
  },
};

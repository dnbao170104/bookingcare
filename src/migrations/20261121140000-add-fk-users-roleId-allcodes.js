"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    // 1. Đảm bảo Allcodes.keyMap có index nếu chưa có
    await queryInterface.sequelize
      .query(
        `
      ALTER TABLE \`Allcodes\`
      ADD INDEX \`idx_allcodes_keyMap\` (\`keyMap\`);
    `,
      )
      .catch(() => {});

    // 2. Thêm ràng buộc khóa ngoại từ Users.roleId -> Allcodes.keyMap
    await queryInterface.addConstraint("Users", {
      fields: ["roleId"],
      type: "foreign key",
      name: "fk_users_roleId_allcodes_keyMap",
      references: {
        table: "Allcodes",
        field: "keyMap",
      },
      onUpdate: "CASCADE",
      onDelete: "RESTRICT",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeConstraint(
      "Users",
      "fk_users_roleId_allcodes_keyMap",
    );
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("chat_messages", "status", {
      type: Sequelize.STRING(20),
      allowNull: true
    });

    await queryInterface.addColumn("chat_messages", "missing", {
      type: Sequelize.TEXT,
      allowNull: true
    });

    await queryInterface.addColumn("chat_messages", "source_type", {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: "notes"
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("chat_messages", "source_type");
    await queryInterface.removeColumn("chat_messages", "missing");
    await queryInterface.removeColumn("chat_messages", "status");
  }
};

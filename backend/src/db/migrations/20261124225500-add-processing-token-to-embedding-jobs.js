"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("embedding_jobs", "processing_token", {
      type: Sequelize.UUID,
      allowNull: true
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("embedding_jobs", "processing_token");
  }
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  // One job row per note: edits re-queue the same row instead of adding new ones.
  async up(queryInterface) {
    await queryInterface.removeIndex("embedding_jobs", "embedding_jobs_note_id");
    await queryInterface.addIndex("embedding_jobs", ["note_id"], {
      unique: true,
      name: "embedding_jobs_note_id_unique"
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex("embedding_jobs", "embedding_jobs_note_id_unique");
    await queryInterface.addIndex("embedding_jobs", ["note_id"], {
      name: "embedding_jobs_note_id"
    });
  }
};

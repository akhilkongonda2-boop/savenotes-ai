"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    // Filters (such as note_id) are applied inside the BM25 index scan, so a
    // user's chunks are not lost behind other users' higher-scoring chunks.
    await queryInterface.sequelize.query(
      "ALTER INDEX note_chunks_chunk_tsv_bm25_idx SET (prefilter = true)"
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      "ALTER INDEX note_chunks_chunk_tsv_bm25_idx SET (prefilter = false)"
    );
  }
};

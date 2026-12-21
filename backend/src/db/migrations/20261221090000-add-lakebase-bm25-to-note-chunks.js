"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query("CREATE EXTENSION IF NOT EXISTS lakebase_text");

    // Stored generated column: Postgres keeps it in sync on every insert/update
    // of chunk_text, so the indexing pipeline needs no changes.
    await queryInterface.sequelize.query(`
      ALTER TABLE note_chunks
      ADD COLUMN chunk_tsv tsvector
      GENERATED ALWAYS AS (to_tsvector('english', chunk_text)) STORED
    `);

    await queryInterface.sequelize.query(
      "CREATE INDEX note_chunks_chunk_tsv_bm25_idx ON note_chunks USING lakebase_bm25 (chunk_tsv)"
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query("DROP INDEX IF EXISTS note_chunks_chunk_tsv_bm25_idx");
    await queryInterface.sequelize.query("ALTER TABLE note_chunks DROP COLUMN IF EXISTS chunk_tsv");
    // The extension is left in place: other objects may depend on it.
  }
};

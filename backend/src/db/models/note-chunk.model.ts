import { DataTypes, Model } from "sequelize";
import { sequelize } from "../sequelize";

export class NoteChunk extends Model {
  declare id: string;
  declare noteId: string;
  declare chunkIndex: number;
  declare chunkText: string;
  declare tokenCount: number;
  declare pageNumber: number | null;
  declare createdAt: Date;
}

NoteChunk.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    noteId: {
      type: DataTypes.UUID,
      allowNull: false
    },
    chunkIndex: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    chunkText: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    tokenCount: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    pageNumber: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  },
  {
    sequelize,
    tableName: "note_chunks",
    underscored: true,
    updatedAt: false,
    indexes: [
      {
        unique: true,
        fields: ["note_id", "chunk_index"]
      }
    ]
  }
);

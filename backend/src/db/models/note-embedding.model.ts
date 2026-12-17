import { DataTypes, Model } from "sequelize";
import { EMBEDDING_DIMENSION } from "../constants";
import { sequelize } from "../sequelize";

class VectorType extends DataTypes.ABSTRACT {
  dimensions: number;

  constructor(dimensions: number) {
    super();
    this.dimensions = dimensions;
  }

  toSql() {
    return `vector(${this.dimensions})`;
  }
}

export class NoteEmbedding extends Model {
  declare id: string;
  declare chunkId: string;
  declare embedding: string;
  declare modelName: string;
  declare createdAt: Date;
}

NoteEmbedding.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    chunkId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true
    },
    embedding: {
      type: new VectorType(EMBEDDING_DIMENSION),
      allowNull: false
    },
    modelName: {
      type: DataTypes.STRING,
      allowNull: false
    }
  },
  {
    sequelize,
    tableName: "note_embeddings",
    underscored: true,
    updatedAt: false
  }
);

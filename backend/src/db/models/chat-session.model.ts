import { DataTypes, Model } from "sequelize";
import { sequelize } from "../sequelize";

export class ChatSession extends Model {
  declare id: string;
  declare userId: string;
  declare noteId: string | null;
  declare title: string;
  declare createdAt: Date;
  declare updatedAt: Date;
}

ChatSession.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false
    },
    noteId: {
      type: DataTypes.UUID,
      allowNull: true
    },
    title: {
      type: DataTypes.STRING(200),
      allowNull: false,
      defaultValue: "New chat"
    }
  },
  {
    sequelize,
    tableName: "chat_sessions",
    underscored: true
  }
);

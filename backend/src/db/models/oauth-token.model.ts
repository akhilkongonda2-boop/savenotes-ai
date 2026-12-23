import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model } from "sequelize";
import { sequelize } from "../sequelize";

export class OAuthToken extends Model<
  InferAttributes<OAuthToken>,
  InferCreationAttributes<OAuthToken>
> {
  declare tokenHash: string;
  declare clientId: string;
  declare userId: string;
  declare scope: CreationOptional<string>;
  declare expiresAt: Date;
  declare revoked: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
}

OAuthToken.init(
  {
    tokenHash: {
      type: DataTypes.STRING(64),
      primaryKey: true,
      allowNull: false,
      field: "token_hash"
    },
    clientId: {
      type: DataTypes.STRING(128),
      allowNull: false,
      field: "client_id"
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
      field: "user_id"
    },
    scope: {
      type: DataTypes.STRING(255),
      allowNull: false,
      defaultValue: "mcp:tools"
    },
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
      field: "expires_at"
    },
    revoked: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: "created_at"
    }
  },
  {
    sequelize,
    tableName: "oauth_tokens",
    timestamps: false
  }
);

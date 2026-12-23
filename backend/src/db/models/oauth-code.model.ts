import { CreationOptional, DataTypes, InferAttributes, InferCreationAttributes, Model } from "sequelize";
import { sequelize } from "../sequelize";

export class OAuthCode extends Model<
  InferAttributes<OAuthCode>,
  InferCreationAttributes<OAuthCode>
> {
  declare codeHash: string;
  declare clientId: string;
  declare userId: string;
  declare redirectUri: string;
  declare codeChallenge: string;
  declare scope: CreationOptional<string>;
  declare expiresAt: Date;
  declare used: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
}

OAuthCode.init(
  {
    codeHash: {
      type: DataTypes.STRING(64),
      primaryKey: true,
      allowNull: false,
      field: "code_hash"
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
    redirectUri: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: "redirect_uri"
    },
    codeChallenge: {
      type: DataTypes.STRING(128),
      allowNull: false,
      field: "code_challenge"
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
    used: {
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
    tableName: "oauth_codes",
    timestamps: false
  }
);

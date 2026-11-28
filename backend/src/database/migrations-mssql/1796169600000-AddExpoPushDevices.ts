import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExpoPushDevices1796169600000 implements MigrationInterface {
  name = 'AddExpoPushDevices1796169600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE [dbo].[notification_push_devices] (
        [id] int IDENTITY(1,1) NOT NULL,
        [userId] int NOT NULL,
        [expoPushToken] varchar(255) NOT NULL,
        [deviceName] nvarchar(120) NULL,
        [createdAt] datetime2(7) NOT NULL CONSTRAINT [DF_notification_push_devices_createdAt] DEFAULT SYSUTCDATETIME(),
        [updatedAt] datetime2(7) NOT NULL CONSTRAINT [DF_notification_push_devices_updatedAt] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_notification_push_devices] PRIMARY KEY ([id]),
        CONSTRAINT [FK_notification_push_devices_user] FOREIGN KEY ([userId]) REFERENCES [dbo].[users]([id]) ON DELETE CASCADE
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX [UQ_notification_push_devices_token] ON [dbo].[notification_push_devices] ([expoPushToken])');
    await queryRunner.query('CREATE INDEX [IDX_notification_push_devices_user] ON [dbo].[notification_push_devices] ([userId])');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE [dbo].[notification_push_devices]');
  }
}

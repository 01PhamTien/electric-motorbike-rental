import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from '../users/user.entity';

@Entity('notification_push_devices')
@Index('UQ_notification_push_devices_token', ['expoPushToken'], { unique: true })
@Index('IDX_notification_push_devices_user', ['userId'])
export class NotificationPushDevice {
  @PrimaryGeneratedColumn() id: number;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId', foreignKeyConstraintName: 'FK_notification_push_devices_user' })
  user: User;
  @Column({ type: 'int' }) userId: number;
  @Column({ type: 'varchar', length: 255 }) expoPushToken: string;
  @Column({ type: 'nvarchar', length: 120, nullable: true }) deviceName: string | null;
  @CreateDateColumn({ type: 'datetime2', default: () => 'SYSUTCDATETIME()' }) createdAt: Date;
  @UpdateDateColumn({ type: 'datetime2', default: () => 'SYSUTCDATETIME()' }) updatedAt: Date;
}

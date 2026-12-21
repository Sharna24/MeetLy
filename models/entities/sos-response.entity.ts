import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { SosAlert } from './sos-alert.entity';
import { User } from './user.entity';

// One row = "this trusted friend is on their way".
@Entity('sos_responses')
@Unique(['alertId', 'responderId'])
export class SosResponse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  alertId: string;

  @ManyToOne(() => SosAlert, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alertId' })
  alert: SosAlert;

  @Column('uuid')
  responderId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'responderId' })
  responder: User;

  @CreateDateColumn()
  createdAt: Date;
}
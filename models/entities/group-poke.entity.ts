import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { GroupPokeStatus } from '../../backend/src/config/group-poke.config';
import { GroupPokeInvitee } from './group-poke-invitee.entity';
import { User } from './user.entity';

// MODEL (M): one group poke (F18): one person asks several friends to do something at a time.
// Each invited friend answers on their own row (GroupPokeInvitee). The organizer then confirms or cancels.
@Entity('group_pokes')
@Index('IDX_group_pokes_organizer', ['organizerId', 'createdAt'])
export class GroupPoke {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organizerId' })
  organizer: User;

  @Column({ type: 'varchar', length: 140 })
  motive: string; // "Study together?"

  @Column({ type: 'date' })
  date: string; // "2026-12-23"

  @Column({ type: 'int' })
  startMin: number; // minutes after midnight, like the routine

  @Column({ type: 'int' })
  endMin: number;

  @Column({ type: 'varchar', default: 'open' })
  status: GroupPokeStatus;

  @OneToMany(() => GroupPokeInvitee, (i) => i.poke)
  invitees: GroupPokeInvitee[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

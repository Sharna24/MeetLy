import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { GroupPokeAnswer } from '../../backend/src/config/group-poke.config';
import { GroupPoke } from './group-poke.entity';
import { User } from './user.entity';

// MODEL (M): one invited friend and their answer to one group poke.
@Entity('group_poke_invitees')
@Index('IDX_group_poke_invitees_poke_user', ['pokeId', 'userId'], { unique: true })
@Index('IDX_group_poke_invitees_user', ['userId'])
export class GroupPokeInvitee {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  pokeId: string;

  @ManyToOne(() => GroupPoke, (p) => p.invitees, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pokeId' })
  poke: GroupPoke;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  // pending = not answered yet. suggest = "I can't then, how about this other time?"
  @Column({ type: 'varchar', default: 'pending' })
  answer: GroupPokeAnswer;

  @Column({ type: 'varchar', length: 200, nullable: true })
  note: string | null;

  // Only for "suggest": the other time that this friend proposes.
  @Column({ type: 'date', nullable: true })
  suggestDate: string | null;

  @Column({ type: 'int', nullable: true })
  suggestStartMin: number | null;

  @Column({ type: 'int', nullable: true })
  suggestEndMin: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt: Date | null;
}

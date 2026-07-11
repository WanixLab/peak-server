import { ApiProperty } from '@nestjs/swagger';

// Shape returned to clients (a safe subset of the `users` table — no password).
export class MemberModel {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  username!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ nullable: true })
  code!: string | null;

  @ApiProperty()
  is_active!: boolean;
}

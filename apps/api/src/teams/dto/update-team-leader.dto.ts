import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';

export class UpdateTeamLeaderDto {
  @ApiProperty({ description: 'ID del integrante activo designado como líder.' })
  @IsMongoId()
  userId: string;
}

import { IsBoolean, IsMongoId } from 'class-validator';

export class UpdateIndividualParticipantDto {
  @IsMongoId()
  userId: string;

  @IsBoolean()
  selected: boolean;
}

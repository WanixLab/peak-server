import { Test, TestingModule } from '@nestjs/testing';
import { ScoringRubricService } from './scoring-rubric.service';

describe('ScoringRubricService', () => {
  let service: ScoringRubricService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ScoringRubricService],
    }).compile();

    service = module.get<ScoringRubricService>(ScoringRubricService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

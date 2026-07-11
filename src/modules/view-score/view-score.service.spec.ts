import { Test, TestingModule } from '@nestjs/testing';
import { ViewScoreService } from './view-score.service';

describe('ViewScoreService', () => {
  let service: ViewScoreService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ViewScoreService],
    }).compile();

    service = module.get<ViewScoreService>(ViewScoreService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

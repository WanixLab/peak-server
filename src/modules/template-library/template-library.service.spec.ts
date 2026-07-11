import { Test, TestingModule } from '@nestjs/testing';
import { TemplateLibraryService } from './template-library.service';

describe('TemplateLibraryService', () => {
  let service: TemplateLibraryService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [TemplateLibraryService],
    }).compile();

    service = module.get<TemplateLibraryService>(TemplateLibraryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

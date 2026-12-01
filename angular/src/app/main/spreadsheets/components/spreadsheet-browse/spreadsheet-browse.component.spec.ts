import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SpreadsheetBrowseComponent } from './spreadsheet-browse.component';

describe('SpreadsheetBrowseComponent', () => {
  let component: SpreadsheetBrowseComponent;
  let fixture: ComponentFixture<SpreadsheetBrowseComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ SpreadsheetBrowseComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SpreadsheetBrowseComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
